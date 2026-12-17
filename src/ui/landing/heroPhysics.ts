/**
 * Shared single-source-of-truth 2D collision + anti-tunneling physics for the
 * orthographic architectural CAD hero simulation.
 * Zero heap allocations per frame.
 */

export interface HeroWallRect {
  cx: number;
  cz: number;
  w: number;
  d: number;
}

export interface HeroCircleObstacle {
  cx: number;
  cz: number;
  r: number;
}

export interface HeroAgentState {
  px: Float32Array;
  pz: Float32Array;
  vx: Float32Array;
  vz: Float32Array;
  lane: Uint8Array;
  prefSpeed: Float32Array;
  phase: Float32Array;
}

export const HERO_AGENT_RADIUS = 0.26;
export const HERO_BOUNDS_Z = 9.7;
export const HERO_SPAWN_X = -15.6;
export const HERO_EXIT_X = 15.8;

/**
 * Resolves single agent circle vs a single AABB wall/obstacle rect + zeroes inward velocity.
 */
function resolveAgentVsRect(
  state: HeroAgentState,
  i: number,
  rect: HeroWallRect,
  radius: number,
  zeroInwardVel: boolean
): void {
  const halfW = rect.w * 0.5;
  const halfD = rect.d * 0.5;
  const minX = rect.cx - halfW;
  const maxX = rect.cx + halfW;
  const minZ = rect.cz - halfD;
  const maxZ = rect.cz + halfD;

  const px = state.px[i];
  const pz = state.pz[i];
  const closestX = Math.max(minX, Math.min(maxX, px));
  const closestZ = Math.max(minZ, Math.min(maxZ, pz));
  const dx = px - closestX;
  const dz = pz - closestZ;
  const dSq = dx * dx + dz * dz;

  if (dSq >= radius * radius) return;

  let nx = 0;
  let nz = 0;
  let pen = 0;

  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    nx = dx / d;
    nz = dz / d;
    pen = radius - d;
  } else {
    // Center inside rectangle: push out along nearest face normal
    const leftPen = px - minX;
    const rightPen = maxX - px;
    const topPen = pz - minZ;
    const botPen = maxZ - pz;
    const minFace = Math.min(leftPen, rightPen, topPen, botPen);
    if (minFace === leftPen) {
      nx = -1;
      pen = leftPen + radius;
    } else if (minFace === rightPen) {
      nx = 1;
      pen = rightPen + radius;
    } else if (minFace === topPen) {
      nz = -1;
      pen = topPen + radius;
    } else {
      nz = 1;
      pen = botPen + radius;
    }
  }

  state.px[i] += nx * pen;
  state.pz[i] += nz * pen;

  if (zeroInwardVel) {
    const vn = state.vx[i] * nx + state.vz[i] * nz;
    if (vn < 0) {
      state.vx[i] -= vn * nx;
      state.vz[i] -= vn * nz;
    }
  }
}

/**
 * Resolves single agent circle vs circular countermeasure obstacle + zeroes inward velocity.
 */
function resolveAgentVsCircle(
  state: HeroAgentState,
  i: number,
  circle: HeroCircleObstacle,
  radius: number,
  zeroInwardVel: boolean
): void {
  const dx = state.px[i] - circle.cx;
  const dz = state.pz[i] - circle.cz;
  const minDist = radius + circle.r;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minDist * minDist) return;

  const d = Math.sqrt(Math.max(1e-6, dSq));
  const nx = dSq > 1e-6 ? dx / d : -1;
  const nz = dSq > 1e-6 ? dz / d : 0;
  const pen = minDist - d;

  state.px[i] += nx * pen;
  state.pz[i] += nz * pen;

  if (zeroInwardVel) {
    const vn = state.vx[i] * nx + state.vz[i] * nz;
    if (vn < 0) {
      state.vx[i] -= vn * nx;
      state.vz[i] -= vn * nz;
    }
  }
}

/**
 * Enforces hard boundary and obstacle collisions across all agents (call on obstacle toggle too).
 */
export function resolveHeroAllObstacles(
  state: HeroAgentState,
  count: number,
  walls: readonly HeroWallRect[],
  baffle: HeroCircleObstacle | null,
  radius = HERO_AGENT_RADIUS,
  zeroInwardVel = true
): void {
  for (let i = 0; i < count; i++) {
    if (state.pz[i] < -HERO_BOUNDS_Z + radius) {
      state.pz[i] = -HERO_BOUNDS_Z + radius;
      if (zeroInwardVel && state.vz[i] < 0) state.vz[i] = 0;
    } else if (state.pz[i] > HERO_BOUNDS_Z - radius) {
      state.pz[i] = HERO_BOUNDS_Z - radius;
      if (zeroInwardVel && state.vz[i] > 0) state.vz[i] = 0;
    }

    for (let w = 0; w < walls.length; w++) {
      resolveAgentVsRect(state, i, walls[w], radius, zeroInwardVel);
    }
    if (baffle) {
      resolveAgentVsCircle(state, i, baffle, radius, zeroInwardVel);
    }
  }
}

export function seedHeroAgents(
  state: HeroAgentState,
  count: number,
  throatPos: readonly [number, number],
  walls: readonly HeroWallRect[],
  baffle: HeroCircleObstacle | null
): void {
  const [tx, tz] = throatPos;
  for (let i = 0; i < count; i++) {
    if (i < Math.floor(count * 0.54)) {
      state.px[i] = tx - 4.2 + ((i * 0.59) % 5.8);
      state.pz[i] = tz + ((i % 7) - 3) * 0.36;
    } else {
      state.px[i] = HERO_SPAWN_X + 0.5 + ((i * 1.91) % 30.0);
      state.pz[i] = ((i % 7) - 3) * 0.85;
    }
    state.lane[i] = i % 3;
    state.prefSpeed[i] = 3.2 + (i % 5) * 0.35;
    state.vx[i] = state.prefSpeed[i] * 0.4;
    state.vz[i] = 0;
    state.phase[i] = i * 0.37;
  }
  // Immediately resolve out of any overlapping walls on frame 0
  resolveHeroAllObstacles(state, count, walls, baffle, HERO_AGENT_RADIUS + 0.05, false);
}

/**
 * Advances hero crowd simulation using 2 fixed sub-steps with clamped dt (<= 0.033s),
 * wall repulsion within 1.5*R, hard wall/obstacle collision resolution, pairwise separation,
 * and post-crowd wall re-clamping so ZERO agents ever overlap walls or obstacles.
 */
export function stepHeroAgents(
  state: HeroAgentState,
  count: number,
  rawDt: number,
  rerouted: boolean,
  throatPos: readonly [number, number],
  walls: readonly HeroWallRect[],
  baffle: HeroCircleObstacle | null
): { throatCount: number; exitedCount: number } {
  const clampedDt = Math.min(0.033, Math.max(0, rawDt));
  const subSteps = 2;
  const subDt = clampedDt / subSteps;
  const [tx] = throatPos;
  const r = HERO_AGENT_RADIUS;
  const repulseRange = r * 1.5;

  for (let sub = 0; sub < subSteps; sub++) {
    // 1. Steering + wall repulsion + integration
    for (let i = 0; i < count; i++) {
      const px = state.px[i];
      const pz = state.pz[i];

      let targetZ = Math.sin(px * 0.22 + state.phase[i]) * 0.55;
      if (rerouted) {
        if (state.lane[i] === 0 && px > -12.5 && px < 13.0) {
          targetZ = -7.85 + ((i % 3) - 1) * 0.42;
        } else if (state.lane[i] === 2 && px > -12.5 && px < 13.0) {
          targetZ = 7.85 + ((i % 3) - 1) * 0.42;
        } else {
          targetZ = Math.sin(state.phase[i]) * 0.45;
        }
      }

      const speedMult = rerouted ? 1.28 : 0.95;
      const desiredVx = state.prefSpeed[i] * speedMult;
      const desiredVz = Math.max(-2.6, Math.min(2.6, (targetZ - pz) * 2.4));

      let ax = (desiredVx - state.vx[i]) * 4.2;
      let az = (desiredVz - state.vz[i]) * 4.2;

      // Soft wall & baffle avoidance within 1.5 * agentRadius
      for (let w = 0; w < walls.length; w++) {
        const rect = walls[w];
        const cx = Math.max(rect.cx - rect.w * 0.5, Math.min(rect.cx + rect.w * 0.5, px));
        const cz = Math.max(rect.cz - rect.d * 0.5, Math.min(rect.cz + rect.d * 0.5, pz));
        const dx = px - cx;
        const dz = pz - cz;
        const dSq = dx * dx + dz * dz;
        const band = repulseRange + r;
        if (dSq < band * band && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const mag = ((band - d) / band) * 14.0;
          ax += (dx / d) * mag;
          az += (dz / d) * mag;
        }
      }
      if (baffle) {
        const dx = px - baffle.cx;
        const dz = pz - baffle.cz;
        const dSq = dx * dx + dz * dz;
        const band = baffle.r + repulseRange;
        if (dSq < band * band && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const mag = ((band - d) / band) * 18.0;
          ax += (dx / d) * mag;
          az += (dz / d) * mag;
        }
      }

      state.vx[i] += ax * subDt;
      state.vz[i] += az * subDt;
      const sp = Math.hypot(state.vx[i], state.vz[i]);
      const maxSp = 5.8;
      if (sp > maxSp) {
        state.vx[i] = (state.vx[i] / sp) * maxSp;
        state.vz[i] = (state.vz[i] / sp) * maxSp;
      }

      state.px[i] += state.vx[i] * subDt;
      state.pz[i] += state.vz[i] * subDt;
    }

    // 2. Hard geometric collision resolution vs walls & baffle
    resolveHeroAllObstacles(state, count, walls, baffle, r, true);

    // 3. Pairwise agent-to-agent overlap separation (dist < 2 * agentRadius)
    const minSep = r * 2.0;
    const minSepSq = minSep * minSep;
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const dx = state.px[j] - state.px[i];
        const dz = state.pz[j] - state.pz[i];
        const dSq = dx * dx + dz * dz;
        if (dSq < minSepSq) {
          const d = Math.sqrt(Math.max(1e-6, dSq));
          const nx = dSq > 1e-6 ? dx / d : 1;
          const nz = dSq > 1e-6 ? dz / d : 0;
          const halfOverlap = (minSep - d) * 0.5;
          state.px[i] -= nx * halfOverlap;
          state.pz[i] -= nz * halfOverlap;
          state.px[j] += nx * halfOverlap;
          state.pz[j] += nz * halfOverlap;
        }
      }
    }

    // 4. Re-clamp strictly against walls and baffle after crowd separation (zero overlap!)
    resolveHeroAllObstacles(state, count, walls, baffle, r, true);
  }

  let throatCount = 0;
  let exitedCount = 0;
  for (let i = 0; i < count; i++) {
    if (!rerouted && state.px[i] > tx - 3.8 && state.px[i] < tx + 3.2 && Math.abs(state.pz[i]) < 2.5) {
      throatCount++;
    }
    if (state.px[i] > HERO_EXIT_X) {
      exitedCount++;
      state.px[i] = HERO_SPAWN_X;
      state.pz[i] = ((i % 7) - 3) * 0.72;
      state.vx[i] = state.prefSpeed[i] * 0.5;
      state.vz[i] = 0;
      for (let w = 0; w < walls.length; w++) {
        resolveAgentVsRect(state, i, walls[w], r + 0.03, false);
      }
      if (baffle) {
        resolveAgentVsCircle(state, i, baffle, r + 0.03, false);
      }
    }
  }

  return { throatCount, exitedCount };
}
