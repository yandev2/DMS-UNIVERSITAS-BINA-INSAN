import { describe, expect, it } from 'vitest';
import { createLogger, REDACT_PATHS } from './index.js';

describe('@dms/logger', () => {
  it('exposes mandatory PII & credential redaction paths', () => {
    expect(REDACT_PATHS).toContain('req.headers.authorization');
    expect(REDACT_PATHS).toContain('req.headers.cookie');
    expect(REDACT_PATHS).toContain('*.password');
    expect(REDACT_PATHS).toContain('*.assessorPasscode');
  });

  it('creates a configured Pino logger instance for test/production environments', () => {
    const log = createLogger({ level: 'silent' as 'error', nodeEnv: 'test', service: 'test-svc' });
    expect(typeof log.info).toBe('function');
    expect(typeof log.error).toBe('function');
  });
});
