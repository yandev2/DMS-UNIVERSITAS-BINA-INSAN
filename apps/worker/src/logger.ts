import { createLogger, REDACT_PATHS } from '@dms/logger';
import { env } from './env.js';

export { REDACT_PATHS };
export const logger = createLogger({
  level: env.LOG_LEVEL,
  nodeEnv: env.NODE_ENV,
  service: 'dms-univbi-worker',
});
