import { loadWorkerEnv, type WorkerEnv } from '@dms/env/worker';

export type { WorkerEnv };
export const env: WorkerEnv = loadWorkerEnv();
