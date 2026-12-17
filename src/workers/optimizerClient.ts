import type { RolloutProgressInfo } from '../engine/headlessRollout';
import type { OptimizerResult } from '../engine/optimizer';
import type { ChaosAuditReport } from '../types';
import type {
  OptimizerWorkerRequest,
  OptimizerWorkerResponse,
  WorkerChaosAuditPayload,
  WorkerOptimizePayload,
  WorkerSafeThresholdPayload,
  WorkerSafeThresholdResult,
  WorkerVerifyManualPayload,
  WorkerVerifyManualResult,
} from './optimizer.worker';
import OptimizerWorker from './optimizer.worker?worker';

export type { RolloutProgressInfo };

interface PendingJob {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  onProgress?: (info: RolloutProgressInfo) => void;
}

let workerInstance: Worker | null = null;
let nextJobId = 1;
const pendingJobs = new Map<number, PendingJob>();

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new OptimizerWorker();
    workerInstance.onmessage = (evt: MessageEvent<OptimizerWorkerResponse>) => {
      const msg = evt.data;
      const entry = pendingJobs.get(msg.jobId);
      if (!entry) return;

      if (msg.type === 'PROGRESS') {
        entry.onProgress?.(msg.progress);
        return;
      }

      pendingJobs.delete(msg.jobId);
      if (msg.type === 'CANCELLED') {
        entry.reject(new DOMException('Optimizer job cancelled', 'AbortError'));
      } else if (msg.type === 'ERROR') {
        entry.reject(new Error(msg.message));
      } else {
        entry.resolve(msg.result);
      }
    };
    workerInstance.onerror = (err) => {
      for (const [id, entry] of pendingJobs.entries()) {
        pendingJobs.delete(id);
        entry.reject(new Error(err.message || 'Optimizer worker failed'));
      }
    };
  }
  return workerInstance;
}

export function allocateOptimizerJobId(): number {
  return nextJobId++;
}

export function cancelOptimizerJob(jobId: number): void {
  if (jobId <= 0) return;
  const entry = pendingJobs.get(jobId);
  if (entry) {
    pendingJobs.delete(jobId);
    entry.reject(new DOMException('Optimizer job cancelled', 'AbortError'));
  }
  if (workerInstance) {
    const req: OptimizerWorkerRequest = { type: 'CANCEL', jobId };
    workerInstance.postMessage(req);
  }
}

export function runOptimizeSurgeWorker(
  jobId: number,
  payload: WorkerOptimizePayload,
  onProgress?: (info: RolloutProgressInfo) => void
): Promise<OptimizerResult> {
  const worker = getWorker();
  return new Promise<OptimizerResult>((resolve, reject) => {
    pendingJobs.set(jobId, {
      resolve: resolve as (v: unknown) => void,
      reject,
      onProgress,
    });
    const req: OptimizerWorkerRequest = { type: 'OPTIMIZE_SURGE', jobId, payload };
    worker.postMessage(req);
  });
}

export function runVerifyManualPlacementWorker(
  jobId: number,
  payload: WorkerVerifyManualPayload,
  onProgress?: (info: RolloutProgressInfo) => void
): Promise<WorkerVerifyManualResult> {
  const worker = getWorker();
  return new Promise<WorkerVerifyManualResult>((resolve, reject) => {
    pendingJobs.set(jobId, {
      resolve: resolve as (v: unknown) => void,
      reject,
      onProgress,
    });
    const req: OptimizerWorkerRequest = { type: 'VERIFY_MANUAL_PLACEMENT', jobId, payload };
    worker.postMessage(req);
  });
}

export function runSafeThresholdWorker(
  jobId: number,
  payload: WorkerSafeThresholdPayload,
  onProgress?: (info: RolloutProgressInfo) => void
): Promise<WorkerSafeThresholdResult> {
  const worker = getWorker();
  return new Promise<WorkerSafeThresholdResult>((resolve, reject) => {
    pendingJobs.set(jobId, {
      resolve: resolve as (v: unknown) => void,
      reject,
      onProgress,
    });
    const req: OptimizerWorkerRequest = { type: 'COMPUTE_SAFE_THRESHOLD', jobId, payload };
    worker.postMessage(req);
  });
}

export function runChaosAuditWorker(
  jobId: number,
  payload: WorkerChaosAuditPayload,
  onProgress?: (info: RolloutProgressInfo) => void
): Promise<ChaosAuditReport> {
  const worker = getWorker();
  return new Promise<ChaosAuditReport>((resolve, reject) => {
    pendingJobs.set(jobId, {
      resolve: resolve as (v: unknown) => void,
      reject,
      onProgress,
    });
    const req: OptimizerWorkerRequest = { type: 'RUN_CHAOS_AUDIT', jobId, payload };
    worker.postMessage(req);
  });
}
