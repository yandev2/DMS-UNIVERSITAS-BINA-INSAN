import { UnrecoverableError } from 'bullmq';
import { describe, expect, it } from 'vitest';
import {
  classifyHttpFailure,
  compressPostPhotoJobSchema,
  researchPermitJobSchema,
  runSchedulerJobSchema,
  validateJobPayload,
} from './job-contracts.js';

describe('Worker Job Contracts & Error Classification', () => {
  it('validates well-formed job payloads cleanly', () => {
    const photo = validateJobPayload(
      compressPostPhotoJobSchema,
      { photoId: 123, requestId: 'req-abc-1234' },
      'compress-post-photo',
    );
    expect(photo.photoId).toBe(123);
    expect(photo.requestId).toBe('req-abc-1234');

    const sched = validateJobPayload(
      runSchedulerJobSchema,
      { jobName: 'expiry-reminders' },
      'run-scheduler',
    );
    expect(sched.jobName).toBe('expiry-reminders');
  });

  it('throws UnrecoverableError on malformed payloads so BullMQ skips retries', () => {
    expect(() =>
      validateJobPayload(compressPostPhotoJobSchema, { photoId: -5 }, 'compress-post-photo'),
    ).toThrow(UnrecoverableError);

    expect(() =>
      validateJobPayload(runSchedulerJobSchema, { jobName: 'unknown-cron' }, 'run-scheduler'),
    ).toThrow(UnrecoverableError);

    expect(() =>
      validateJobPayload(researchPermitJobSchema, { requestId: 'abc' }, 'issue-research-permit'),
    ).toThrow(UnrecoverableError);
  });

  it('classifies permanent 4xx errors as UnrecoverableError and transient 408/429/5xx as retryable', () => {
    expect(classifyHttpFailure(400, 'Bad Request', 'API')).toBeInstanceOf(UnrecoverableError);
    expect(classifyHttpFailure(404, 'Not Found', 'API')).toBeInstanceOf(UnrecoverableError);
    expect(classifyHttpFailure(422, 'Validation failed', 'API')).toBeInstanceOf(UnrecoverableError);

    const err408 = classifyHttpFailure(408, 'Timeout', 'API');
    expect(err408).toBeInstanceOf(Error);
    expect(err408).not.toBeInstanceOf(UnrecoverableError);

    const err429 = classifyHttpFailure(429, 'Rate limited', 'API');
    expect(err429).toBeInstanceOf(Error);
    expect(err429).not.toBeInstanceOf(UnrecoverableError);

    const err503 = classifyHttpFailure(503, 'Service unavailable', 'API');
    expect(err503).toBeInstanceOf(Error);
    expect(err503).not.toBeInstanceOf(UnrecoverableError);
  });
});
