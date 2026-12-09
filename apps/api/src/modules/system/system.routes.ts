import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import {
  auditLogQuerySchema,
  backupScheduleSchema,
  createBackupSchema,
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
    const [archives, schedule, jobStatus] = await Promise.all([
      systemService.listBackups(c.get('authUser')),
      systemService.getBackupSchedule(),
      systemService.getBackupJobStatus(),
    ]);
    return c.json(ok({ archives, schedule, jobStatus }));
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
  .get('/backups/:fileName/download', async (c) => {
    const file = await systemService.downloadBackupArchive(
      c.req.param('fileName'),
      c.get('authUser'),
    );
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${file.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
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
