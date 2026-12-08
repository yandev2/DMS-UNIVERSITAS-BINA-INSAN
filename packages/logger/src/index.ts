import pino, { type Logger } from 'pino';

export const REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.token',
  '*.sessionToken',
  '*.secret',
  '*.passcode',
  '*.assessorPasscode',
  '*.apiKey',
  '*.authorization',
  '*.cookie',
  'password',
  'token',
  'secret',
  'passcode',
];

export interface CreateLoggerOptions {
  level: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
  nodeEnv: 'development' | 'test' | 'production';
  service?: string;
}

export function createLogger(options: CreateLoggerOptions): Logger {
  return pino({
    level: options.level,
    ...(options.service ? { base: { service: options.service } } : {}),
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
    ...(options.nodeEnv === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
              ignore: 'pid,hostname',
            },
          },
        }
      : {}),
  });
}
