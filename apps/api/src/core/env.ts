import { loadApiEnv, type ApiEnv } from '@dms/env/api';

export type { ApiEnv };
export const env: ApiEnv = loadApiEnv();
