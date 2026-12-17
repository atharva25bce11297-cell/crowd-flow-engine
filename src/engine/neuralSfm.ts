import type * as ort from 'onnxruntime-web/wasm';
import { fetchCalibrationSummary, fetchProNeuralModelBuffer } from '../services/api';

type OrtModule = typeof import('onnxruntime-web/wasm');

const FEATURE_DIM = 50;
const MAX_NEIGHBORS = 8;
const NEIGHBOR_RADIUS = 4.0;
const NEIGHBOR_RADIUS_SQ = NEIGHBOR_RADIUS * NEIGHBOR_RADIUS;
const DENSITY_RADIUS_SQ = 1.5 * 1.5;
const DENSITY_AREA = Math.PI * DENSITY_RADIUS_SQ;
const MAX_WALL_DIST = 3.0;
const CELL_SIZE_M = 4.0; // Spatial hash bucket size (meters)

/**
 * Out-of-Distribution (OOD) safety blend weight for extreme compression (> 3.8 ppl/m^2).
 * Smoothly tapers ONNX residual authority down to 0.15 so damped contact mechanics dominate.
 */
export function computeOodNeuralWeight(localDensity: number): number {
    return Math.max(0.15, Math.min(1.0, 1.0 - (localDensity - 3.8) / 2.2));
}

export interface WallSdf {
    width: number;
    height: number;
    cellSizeMeters: number;
    dx: Float32Array;
    dy: Float32Array;
    dist: Float32Array;
}

export interface CrowdCalibration {
    feature_dim: number;
    free_speed: {
        mean_m_s: number;
        std_m_s: number;
        p10_m_s: number;
        p90_m_s: number;
    };
    fundamental_diagram: Array<{
        density_center: number;
        mean_speed_m_s: number;
        std_speed_m_s: number;
        samples: number;
    }>;
    total_samples: number;
}

/**
 * 2-pass Euclidean Wall & Obstacle SDF from a binary floorplan grid.
 * wallGrid[z * cols + x] === 1 marks a non-walkable wall/barricade/hazard cell.
 */
export function buildFloorplanWallSdf(
    wallGrid: Uint8Array,
    width: number,
    height: number,
    cellSizeMeters: number
): WallSdf {
    const n = width * height;
    const nearX = new Int32Array(n).fill(-1);
    const nearY = new Int32Array(n).fill(-1);
    const distSq = new Float32Array(n).fill(1e9);

    for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const idx = row + x;
            if (wallGrid[idx] !== 0) {
                nearX[idx] = x;
                nearY[idx] = y;
                distSq[idx] = 0;
            }
        }
    }

    const relax = (idx: number, x: number, y: number, nIdx: number) => {
        const nx = nearX[nIdx];
        if (nx < 0) return;
        const ny = nearY[nIdx];
        const ddx = x - nx;
        const ddy = y - ny;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 < distSq[idx]) {
            distSq[idx] = d2;
            nearX[idx] = nx;
            nearY[idx] = ny;
        }
    };

    for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const idx = row + x;
            if (distSq[idx] === 0) continue;
            if (x > 0) relax(idx, x, y, idx - 1);
            if (y > 0) {
                const up = idx - width;
                relax(idx, x, y, up);
                if (x > 0) relax(idx, x, y, up - 1);
                if (x < width - 1) relax(idx, x, y, up + 1);
            }
        }
    }

    for (let y = height - 1; y >= 0; y--) {
        const row = y * width;
        for (let x = width - 1; x >= 0; x--) {
            const idx = row + x;
            if (distSq[idx] === 0) continue;
            if (x < width - 1) relax(idx, x, y, idx + 1);
            if (y < height - 1) {
                const down = idx + width;
                relax(idx, x, y, down);
                if (x < width - 1) relax(idx, x, y, down + 1);
                if (x > 0) relax(idx, x, y, down - 1);
            }
        }
    }

    const dx = new Float32Array(n);
    const dy = new Float32Array(n);
    const dist = new Float32Array(n);

    for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const idx = row + x;
            const dMeters = Math.sqrt(distSq[idx]) * cellSizeMeters;
            if (nearX[idx] < 0 || dMeters >= MAX_WALL_DIST) {
                dx[idx] = 0;
                dy[idx] = 0;
                dist[idx] = MAX_WALL_DIST;
            } else {
                // Points FROM agent TOWARD nearest wall (matches ml/prepare_data.py)
                const vx = nearX[idx] - x;
                const vy = nearY[idx] - y;
                const len = Math.hypot(vx, vy);
                dx[idx] = len > 1e-4 ? vx / len : 0;
                dy[idx] = len > 1e-4 ? vy / len : 0;
                dist[idx] = dMeters;
            }
        }
    }

    return { width, height, cellSizeMeters, dx, dy, dist };
}

export class NeuralSfmEngine {
    private ortModule: OrtModule | null = null;
    private session: ort.InferenceSession | null = null;
    private calibration: CrowdCalibration | null = null;
    private busy = false;
    private capacity = 0;

    private featureBuf = new Float32Array(0);
    private latestResiduals = new Float32Array(0); // [delta_ax_mps2, delta_az_mps2, hesitation] * N
    private xmBuf = new Float32Array(0);
    private zmBuf = new Float32Array(0);
    private vxmBuf = new Float32Array(0);
    private vzmBuf = new Float32Array(0);
    private bucketNext = new Int32Array(0);
    private bucketHead = new Int32Array(0);
    private nnDistSq = new Float32Array(MAX_NEIGHBORS);
    private nnIdx = new Int32Array(MAX_NEIGHBORS);

    public ready = false;
    public status: 'IDLE' | 'LOADING' | 'READY' | 'UNENTITLED' = 'UNENTITLED';
    public lastInferenceMs = 0;
    public activeResultCount = 0;

    async init(entitled = false): Promise<boolean> {
        // Guests / free tier stay strictly on Analytical SFM without calling /api/pro/neural-session
        if (!entitled) {
            this.ready = false;
            this.status = 'UNENTITLED';
            return false;
        }
        if (this.status === 'LOADING') {
            return this.ready;
        }
        this.status = 'LOADING';
        try {
            const [modelBuffer, calSummary] = await Promise.all([
                fetchProNeuralModelBuffer(),
                fetchCalibrationSummary().catch(() => null),
            ]);

            if (calSummary && typeof calSummary === 'object') {
                this.calibration = calSummary as CrowdCalibration;
            }

            if (!modelBuffer) {
                this.ready = false;
                this.status = 'UNENTITLED';
                return false;
            }

            const ortMod = this.ortModule ?? (await import('onnxruntime-web/wasm'));
            this.ortModule = ortMod;

            ortMod.env.wasm.wasmPaths = '/ort/';
            ortMod.env.wasm.numThreads = 1; // Safe without COOP/COEP headers; SIMD stays active

            const session = await ortMod.InferenceSession.create(new Uint8Array(modelBuffer), {
                executionProviders: ['wasm'],
                graphOptimizationLevel: 'all',
            });

            this.session = session;
            // Warm up WASM JIT kernels once so the first crowd batch has no compilation spike
            const warmup = new ortMod.Tensor('float32', new Float32Array(FEATURE_DIM), [1, FEATURE_DIM]);
            await session.run({ agent_state: warmup });
            this.ready = true;
            this.status = 'READY';
            console.info('[NeuralSFM] Loaded Pro ONNX weights in RAM (WASM SIMD)');
            return true;
        } catch {
            this.ready = false;
            this.status = 'UNENTITLED';
            return false;
        }
    }

    getCalibration(): CrowdCalibration | null {
        return this.calibration;
    }

    getLatestResiduals(): Float32Array {
        return this.latestResiduals;
    }

    getFeatureBuffer(): Float32Array {
        return this.featureBuf;
    }

    getFeatureStride(): number {
        return FEATURE_DIM;
    }

    getBufferCapacity(): number {
        return this.capacity;
    }

    resetResiduals(): void {
        this.latestResiduals.fill(0);
        this.activeResultCount = 0;
    }

    /** Keeps residual buffer aligned when crowdPhysics swap-removes an exiting agent. */
    swapRemoveResidual(idx: number, last: number): void {
        if (idx === last) return;
        const dst = idx * 3;
        const src = last * 3;
        if (src + 2 < this.latestResiduals.length) {
            this.latestResiduals[dst] = this.latestResiduals[src];
            this.latestResiduals[dst + 1] = this.latestResiduals[src + 1];
            this.latestResiduals[dst + 2] = this.latestResiduals[src + 2];
        }
    }

    private ensureCapacity(count: number) {
        if (count <= this.capacity) return;
        this.capacity = Math.max(count, Math.ceil(count * 1.25));
        this.featureBuf = new Float32Array(this.capacity * FEATURE_DIM);
        this.latestResiduals = new Float32Array(this.capacity * 3);
        this.xmBuf = new Float32Array(this.capacity);
        this.zmBuf = new Float32Array(this.capacity);
        this.vxmBuf = new Float32Array(this.capacity);
        this.vzmBuf = new Float32Array(this.capacity);
        this.bucketNext = new Int32Array(this.capacity);
    }

    /**
     * Zero-GC SoA batch inference directly from crowdPhysics.ts typed arrays.
     * Converts grid-cell positions/velocities into meters/m/s automatically.
     */
    requestStepSoA(
        count: number,
        x: Float32Array,
        z: Float32Array,
        vx: Float32Array,
        vz: Float32Array,
        goalX: Float32Array,
        goalZ: Float32Array,
        vPrefMps: Float32Array,
        sdf: WallSdf | null,
        cellMeters: number,
        urgency: number,
        densityScale: number,
        groupIds?: Int32Array | null
    ): void {
        if (!this.ready || !this.session || this.busy || count === 0) return;

        this.ensureCapacity(count);
        const feat = this.featureBuf;
        const xmArr = this.xmBuf;
        const zmArr = this.zmBuf;
        const vxmArr = this.vxmBuf;
        const vzmArr = this.vzmBuf;

        // 1. Convert to meters and compute tight spatial bounds for a zero-GC flat 2D bucket grid
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let i = 0; i < count; i++) {
            const xm = x[i] * cellMeters;
            const zm = z[i] * cellMeters;
            xmArr[i] = xm;
            zmArr[i] = zm;
            vxmArr[i] = vx[i] * cellMeters;
            vzmArr[i] = vz[i] * cellMeters;
            if (xm < minX) minX = xm;
            if (xm > maxX) maxX = xm;
            if (zm < minZ) minZ = zm;
            if (zm > maxZ) maxZ = zm;
        }

        const oxCell = Math.floor(minX / CELL_SIZE_M);
        const ozCell = Math.floor(minZ / CELL_SIZE_M);
        const bucketCols = Math.max(1, Math.floor(maxX / CELL_SIZE_M) - oxCell + 1);
        const bucketRows = Math.max(1, Math.floor(maxZ / CELL_SIZE_M) - ozCell + 1);
        const totalBuckets = bucketCols * bucketRows;
        if (this.bucketHead.length < totalBuckets) {
            this.bucketHead = new Int32Array(totalBuckets);
        }
        const head = this.bucketHead;
        head.fill(-1, 0, totalBuckets);
        const next = this.bucketNext;

        for (let i = 0; i < count; i++) {
            const cx = Math.floor(xmArr[i] / CELL_SIZE_M) - oxCell;
            const cz = Math.floor(zmArr[i] / CELL_SIZE_M) - ozCell;
            const bIdx = cz * bucketCols + cx;
            next[i] = head[bIdx];
            head[bIdx] = i;
        }

        // 2. Pack 50 features per agent (exact schema of ml/prepare_data.py)
        const myInvCell = 1 / CELL_SIZE_M;
        for (let i = 0; i < count; i++) {
            const base = i * FEATURE_DIM;
            feat.fill(0, base, base + FEATURE_DIM);

            const xm = xmArr[i];
            const zm = zmArr[i];
            const vxm = vxmArr[i];
            const vzm = vzmArr[i];

            feat[base] = vxm;
            feat[base + 1] = vzm;
            feat[base + 2] = goalX[i];
            feat[base + 3] = goalZ[i];
            feat[base + 4] = vPrefMps[i];
            feat[base + 6] = urgency;

            if (sdf) {
                const gx = Math.max(0, Math.min(sdf.width - 1, x[i] | 0));
                const gz = Math.max(0, Math.min(sdf.height - 1, z[i] | 0));
                const sIdx = gz * sdf.width + gx;
                feat[base + 7] = sdf.dx[sIdx];
                feat[base + 8] = sdf.dy[sIdx];
                feat[base + 9] = sdf.dist[sIdx];
            } else {
                feat[base + 9] = MAX_WALL_DIST;
            }

            const cx = Math.floor(xm * myInvCell) - oxCell;
            const cz = Math.floor(zm * myInvCell) - ozCell;
            const zMin = cz > 0 ? cz - 1 : 0;
            const zMax = cz + 1 < bucketRows ? cz + 1 : bucketRows - 1;
            const xMin = cx > 0 ? cx - 1 : 0;
            const xMax = cx + 1 < bucketCols ? cx + 1 : bucketCols - 1;

            let closeCount = 0;
            let found = 0;
            this.nnDistSq.fill(Infinity);

            for (let bz = zMin; bz <= zMax; bz++) {
                const rowOff = bz * bucketCols;
                for (let bx = xMin; bx <= xMax; bx++) {
                    let j = head[rowOff + bx];
                    while (j !== -1) {
                        if (j !== i) {
                            const dx = xmArr[j] - xm;
                            const dz = zmArr[j] - zm;
                            const d2 = dx * dx + dz * dz;
                            if (d2 <= NEIGHBOR_RADIUS_SQ) {
                                if (d2 <= DENSITY_RADIUS_SQ) closeCount++;
                                if (found < MAX_NEIGHBORS || d2 < this.nnDistSq[MAX_NEIGHBORS - 1]) {
                                    let pos = found < MAX_NEIGHBORS ? found++ : MAX_NEIGHBORS - 1;
                                    while (pos > 0 && d2 < this.nnDistSq[pos - 1]) {
                                        this.nnDistSq[pos] = this.nnDistSq[pos - 1];
                                        this.nnIdx[pos] = this.nnIdx[pos - 1];
                                        pos--;
                                    }
                                    this.nnDistSq[pos] = d2;
                                    this.nnIdx[pos] = j;
                                }
                            }
                        }
                        j = next[j];
                    }
                }
            }

            feat[base + 5] = (closeCount * densityScale) / DENSITY_AREA;

            const myGroup = groupIds ? groupIds[i] : -1;
            for (let k = 0; k < found; k++) {
                const j = this.nnIdx[k];
                const slot = base + 10 + k * 5;
                feat[slot] = xmArr[j] - xm;
                feat[slot + 1] = zmArr[j] - zm;
                feat[slot + 2] = vxmArr[j] - vxm;
                feat[slot + 3] = vzmArr[j] - vzm;
                feat[slot + 4] = myGroup >= 0 && groupIds && myGroup === groupIds[j] ? 1.0 : 0.0;
            }
        }

        // 3. Fire non-blocking ONNX batch inference
        const ortMod = this.ortModule;
        if (!ortMod) return;
        this.busy = true;
        const inputSlice = feat.subarray(0, count * FEATURE_DIM);
        const tensor = new ortMod.Tensor('float32', inputSlice, [count, FEATURE_DIM]);
        const t0 = performance.now();

        this.session
            .run({ agent_state: tensor })
            .then((results) => {
                const out = results.steering_residual.data as Float32Array;
                const copyLen = Math.min(out.length, this.latestResiduals.length);
                this.latestResiduals.set(out.subarray(0, copyLen));
                this.activeResultCount = Math.floor(copyLen / 3);
                this.lastInferenceMs = performance.now() - t0;
            })
            .catch((err) => {
                console.warn('[NeuralSFM] Inference tick failed:', err);
            })
            .finally(() => {
                this.busy = false;
            });
    }
}