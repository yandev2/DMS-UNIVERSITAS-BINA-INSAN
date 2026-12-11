import { Readable } from 'node:stream';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import {
  auditLogQuerySchema,
  backupScheduleSchema,
  createBackupSchema,
  initBackupUploadSchema,
  PERMISSIONS,
  restoreBackupSchema,
} from '@dms/shared';
import { getClientMeta, requireAuth, type AppVariables } from '../../core/auth/middleware.js';
import { ForbiddenError } from '../../core/errors/app-error.js';
import { ok } from '../../core/http/response.js';
import { hasAnyPermission } from '../../core/policy/access-policy.js';
import { verifyInternalWorkerToken } from '../../core/security/crypto-keys.js';
import * as schedulerService from './scheduler.service.js';
import * as systemService from './system.service.js';

export const systemRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', requireAuth)
  .get('/notifications', async (c) => {
    const data = await systemService.listUserNotifications(c.get('authUser'));
    return c.json(ok(data));
  })
  .patch('/notifications/read-all', async (c) => {
    await systemService.markAllNotificationsRead(c.get('authUser'));
    return c.json(ok({ updated: true }));
  })
  .patch('/notifications/:id/read', async (c) => {
    await systemService.markNotificationRead(c.req.param('id'), c.get('authUser'));
    return c.json(ok({ updated: true }));
  })
  .delete('/notifications/:id', async (c) => {
    await systemService.deleteUserNotification(c.req.param('id'), c.get('authUser'));
    return c.json(ok({ deleted: true }));
  })
  .get('/audit-logs', zValidator('query', auditLogQuerySchema), async (c) => {
    const result = await systemService.listAuditLogs(c.get('authUser'), c.req.valid('query'));
    return c.json(ok(result.items, result.meta));
  })
  .get('/health', async (c) => {
    const data = await systemService.getSystemHealth(c.get('authUser'));
    return c.json(ok(data));
  })
  .get('/backups', async (c) => {
    const [archives, schedule, jobStatus, lastScheduledRun] = await Promise.all([
      systemService.listBackups(c.get('authUser')),
      systemService.getBackupSchedule(),
      systemService.getBackupJobStatus(),
      systemService.getLastScheduledBackupRun(),
    ]);
    return c.json(ok({ archives, schedule, jobStatus, lastScheduledRun }));
  })
  .post('/backups', zValidator('json', createBackupSchema), async (c) => {
    const created = await systemService.createBackupArchive(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(created), 201);
  })
  .patch('/backups/schedule', zValidator('json', backupScheduleSchema), async (c) => {
    const updated = await systemService.updateBackupSchedule(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post('/backups/upload/init', zValidator('json', initBackupUploadSchema), async (c) => {
    const session = await systemService.initBackupChunkedUpload(
      c.req.valid('json'),
      c.get('authUser'),
    );
    return c.json(ok(session), 201);
  })
  .put('/backups/upload/:uploadId/chunk/:index', async (c) => {
    const uploadId = c.req.param('uploadId');
    const chunkIndex = Number(c.req.param('index'));
    const rawBuf = Buffer.from(await c.req.arrayBuffer());
    const result = await systemService.receiveBackupUploadChunk(
      uploadId,
      chunkIndex,
      rawBuf,
      c.get('authUser'),
    );
    return c.json(ok(result));
  })
  .post('/backups/upload/:uploadId/complete', async (c) => {
    const uploadId = c.req.param('uploadId');
    const completed = await systemService.completeBackupChunkedUpload(
      uploadId,
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(completed), 201);
  })
  .delete('/backups/upload/:uploadId', async (c) => {
    const uploadId = c.req.param('uploadId');
    const aborted = await systemService.abortBackupChunkedUpload(uploadId, c.get('authUser'));
    return c.json(ok(aborted));
  })
  .get('/backups/:fileName/download', async (c) => {
    const file = await systemService.downloadBackupArchiveStream(
      c.req.param('fileName'),
      c.get('authUser'),
    );
    const total = file.sizeBytes;
    const rangeHeader = c.req.header('range');

    const baseHeaders: Record<string, string> = {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${file.fileName}"`,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    };

    if (rangeHeader) {
      const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
        if (
          Number.isInteger(start) &&
          Number.isInteger(end) &&
          start >= 0 &&
          end >= start &&
          start < total
        ) {
          const chunkLen = end - start + 1;
          const nodeStream = file.openStream({ start, end });
          const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
          return new Response(webStream, {
            status: 206,
            headers: {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Content-Length': String(chunkLen),
            },
          });
        }
      }
    }

    const nodeStream = file.openStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new Response(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(total),
      },
    });
  })
  .delete('/backups/:fileName', async (c) => {
    await systemService.deleteBackupArchive(
      c.req.param('fileName'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok({ deleted: true }));
  })
  .post('/backups/restore', zValidator('json', restoreBackupSchema), async (c) => {
    const res = await systemService.restoreBackupArchive(
      c.req.valid('json'),
      c.get('authUser'),
      getClientMeta(c),
    );
    return c.json(ok(res));
  })
  .post('/scheduler/run/:jobName', async (c) => {
    if (
      !hasAnyPermission(c.get('authUser'), [
        PERMISSIONS.SYSTEM_HEALTH_VIEW,
        PERMISSIONS.SYSTEM_BACKUP_MANAGE,
      ])
    ) {
      throw new ForbiddenError('Anda tidak memiliki izin memicu scheduler sistem secara manual.');
    }
    const jobName = c.req.param('jobName');
    if (jobName === 'expiry-reminders') {
      return c.json(ok(await schedulerService.runExpiryRemindersJob()));
    }
    if (jobName === 'cleanup-exports') {
      return c.json(ok(await schedulerService.runCleanupExportsJob()));
    }
    if (jobName === 'scheduled-backup') {
      return c.json(ok(await systemService.runScheduledBackupEvaluation()));
    }
    throw new ForbiddenError(`Job scheduler '${jobName}' tidak dikenal.`);
  });

export const internalSchedulerRoutes = new Hono()
  .post('/backup-process', async (c) => {
    verifyInternalWorkerToken(c.req.header('x-internal-worker-token'));
    const body = (await c.req.json()) as {
      mode: 'db_only' | 'full';
      actorId: number;
      meta: { ipAddress: string | null; userAgent: string | null };
    };
    return c.json(
      ok(await systemService.executeBackupArchiveJob(body.mode, body.actorId, body.meta)),
    );
  })
  .post('/backup-restore', async (c) => {
    verifyInternalWorkerToken(c.req.header('x-internal-worker-token'));
    const body = (await c.req.json()) as {
      fileName: string;
      actorId: number;
      meta: { ipAddress: string | null; userAgent: string | null };
    };
    return c.json(
      ok(await systemService.executeRestoreArchiveJob(body.fileName, body.actorId, body.meta)),
    );
  })
  .post('/:jobName', async (c) => {
    verifyInternalWorkerToken(c.req.header('x-internal-worker-token'));
    const jobName = c.req.param('jobName');
    if (jobName === 'expiry-reminders') {
      return c.json(ok(await schedulerService.runExpiryRemindersJob()));
    }
    if (jobName === 'cleanup-exports') {
      return c.json(ok(await schedulerService.runCleanupExportsJob()));
    }
    if (jobName === 'scheduled-backup') {
      return c.json(ok(await systemService.runScheduledBackupEvaluation()));
    }
    return c.json(ok({ skipped: true }));
  });
