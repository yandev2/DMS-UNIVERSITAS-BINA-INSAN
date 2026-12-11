import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { ZipArchive } from 'archiver';
import { and, count, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { accounts, activityLog, notifications, sessions, settings, users } from '@dms/db/schema';
import {
  AUDIT_LOG_PERMISSIONS,
  backupScheduleSchema,
  PERMISSIONS,
  type AuditLogQuery,
  type BackupScheduleConfig,
  type CreateBackupInput,
  type InitBackupUploadInput,
  type RestoreBackupInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { verifyPassword } from '../../core/auth/session.js';
import { cacheClient } from '../../core/cache/cache-client.js';
import { db, pool } from '../../core/db.js';
import { env } from '../../core/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../core/errors/app-error.js';
import { assertSafeArchiveEntry } from '../../core/files/file-validator.js';
import {
  checkStorageDiskWritable,
  cleanupStaleBackupUploadDirs,
  computeFileSha256Streaming,
  createBackupUploadSessionFiles,
  deleteStorageFile,
  getStorageDiskCapacity,
  inspectBackupUploadSessionState,
  listStorageRootFiles,
  measureStorageDiskStats,
  moveFileToStorage,
  openLocalWriteStream,
  openStorageReadStream,
  pruneStorageRootFiles,
  readBackupUploadSessionMetaJson,
  readLocalUtf8File,
  removeBackupUploadSessionDir,
  resolveStoragePath,
  statStorageFile,
  withTempWorkspace,
  writeBackupUploadChunkAtOffset,
  type ManagedStorageDisk,
} from '../../core/files/storage.js';
import { checkLibreOfficeAvailable } from '../../core/pdf-docx/docx-processor.js';
import { logger } from '../../core/logger.js';
import {
  hasAnyPermission,
  hasPermission,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import {
  enqueueSystemBackupJob,
  enqueueSystemRestoreJob,
} from '../../core/queue/system-backup-queue.js';
import {
  buildSafeUploadedBackupFileName,
  extractBackupDatabaseSqlStreaming,
  extractBackupStorageEntriesStreaming,
  validateBackupZipFileStreaming,
} from './backup-archive.helper.js';
import {
  findActiveSessionsSnapshot,
  findSettingRowByKey,
  upsertSettingValue,
} from './system.repository.js';

const execFileAsync = promisify(execFile);
const BACKUP_SCHEDULE_SETTING_KEY = 'system_backup_schedule';
const BACKUP_LAST_RUN_SETTING_KEY = 'system_backup_schedule_last_run';
const BACKUP_JOB_STATUS_KEY = 'system_backup_job_status';
const BACKUP_SCHEDULE_WINDOW_MINUTES = 15;
const STALE_BACKUP_JOB_MS = 30 * 60 * 1000; // 30 menit — auto-recover bila proses mati mendadak (OOM/restart)

export interface ScheduledBackupLastRun {
  slotKey: string;
  runDateWib: string;
  executedAt: string;
  fileName: string;
  mode: 'db_only' | 'full';
}

export interface BackupScheduleEvaluation {
  shouldRun: boolean;
  reason?:
    | 'disabled'
    | 'invalid_time'
    | 'not_scheduled_day'
    | 'outside_schedule_window'
    | 'already_ran_for_slot';
  slotKey?: string;
  runDateWib?: string;
  currentWib: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getJakartaClockParts(date: Date): {
  dateIso: string;
  dayOfWeek: number;
  hour: number;
  minute: number;
  totalMinutes: number;
  displayWib: string;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const year = read('year');
  const month = read('month');
  const day = read('day');
  const weekday = read('weekday');
  const hour = Number(read('hour')) % 24;
  const minute = Number(read('minute'));
  const dateIso = `${year}-${month}-${day}`;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');

  return {
    dateIso,
    dayOfWeek: WEEKDAY_MAP[weekday] ?? 0,
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
    displayWib: `${dateIso} ${hh}:${mm} WIB`,
  };
}

/**
 * Pure evaluator jadwal backup otomatis berbasis zona waktu WIB (Asia/Jakarta).
 * Mendukung frekuensi `daily` / `weekly` (Minggu), presisi menit `HH:mm`,
 * jendela toleransi 15 menit (termasuk lintas tengah malam 23:55 -> 00:00),
 * serta idempotensi per slot agar tidak pernah berjalan ganda.
 */
export function evaluateBackupScheduleDue(
  schedule: BackupScheduleConfig,
  now: Date,
  lastRun: ScheduledBackupLastRun | null,
): BackupScheduleEvaluation {
  const nowParts = getJakartaClockParts(now);

  if (!schedule.enabled) {
    return { shouldRun: false, reason: 'disabled', currentWib: nowParts.displayWib };
  }

  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(schedule.timeWib);
  if (!timeMatch) {
    return { shouldRun: false, reason: 'invalid_time', currentWib: nowParts.displayWib };
  }

  const targetMinutes = Number(timeMatch[1]) * 60 + Number(timeMatch[2]);

  // Kandidat 1: slot hari ini; Kandidat 2: slot kemarin jika baru lewat tengah malam (< 15 menit)
  const candidates: Array<{ dateIso: string; dayOfWeek: number; diffMinutes: number }> = [
    {
      dateIso: nowParts.dateIso,
      dayOfWeek: nowParts.dayOfWeek,
      diffMinutes: nowParts.totalMinutes - targetMinutes,
    },
  ];

  if (nowParts.totalMinutes < BACKUP_SCHEDULE_WINDOW_MINUTES) {
    const prevParts = getJakartaClockParts(new Date(now.getTime() - 24 * 60 * 60 * 1000));
    candidates.push({
      dateIso: prevParts.dateIso,
      dayOfWeek: prevParts.dayOfWeek,
      diffMinutes: nowParts.totalMinutes + 24 * 60 - targetMinutes,
    });
  }

  let matchedWrongDay = false;

  for (const candidate of candidates) {
    const inWindow =
      candidate.diffMinutes >= 0 && candidate.diffMinutes < BACKUP_SCHEDULE_WINDOW_MINUTES;
    if (!inWindow) continue;

    if (schedule.frequency === 'weekly' && candidate.dayOfWeek !== 0) {
      matchedWrongDay = true;
      continue;
    }

    const slotKey = `${candidate.dateIso}|${schedule.frequency}|${schedule.timeWib}`;
    if (lastRun?.slotKey === slotKey) {
      return {
        shouldRun: false,
        reason: 'already_ran_for_slot',
        slotKey,
        runDateWib: candidate.dateIso,
        currentWib: nowParts.displayWib,
      };
    }

    return {
      shouldRun: true,
      slotKey,
      runDateWib: candidate.dateIso,
      currentWib: nowParts.displayWib,
    };
  }

  if (matchedWrongDay || (schedule.frequency === 'weekly' && nowParts.dayOfWeek !== 0)) {
    return { shouldRun: false, reason: 'not_scheduled_day', currentWib: nowParts.displayWib };
  }

  return { shouldRun: false, reason: 'outside_schedule_window', currentWib: nowParts.displayWib };
}

export interface SystemBackupJobStatus {
  status: 'idle' | 'processing' | 'completed' | 'failed';
  type: 'backup' | 'restore' | null;
  progress: number;
  stage: string;
  fileName?: string;
  error?: string;
  updatedAt: string;
}

export async function getBackupJobStatus(): Promise<SystemBackupJobStatus> {
  const row = await findSettingRowByKey(BACKUP_JOB_STATUS_KEY);
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value) as SystemBackupJobStatus;
      if (parsed.status === 'processing') {
        const updatedMs = Date.parse(parsed.updatedAt);
        if (!Number.isNaN(updatedMs) && Date.now() - updatedMs > STALE_BACKUP_JOB_MS) {
          return {
            ...parsed,
            status: 'failed',
            progress: 100,
            stage: 'Proses sebelumnya terhenti tak terduga (> 30 menit tanpa pembaruan).',
            error:
              parsed.error ??
              'Kunci proses otomatis dilepaskan karena melewati batas 30 menit tanpa respons.',
          };
        }
      }
      return parsed;
    } catch {
      // fallback
    }
  }
  return {
    status: 'idle',
    type: null,
    progress: 0,
    stage: '',
    updatedAt: new Date().toISOString(),
  };
}

async function setBackupJobStatus(next: SystemBackupJobStatus): Promise<void> {
  await upsertSettingValue({
    key: BACKUP_JOB_STATUS_KEY,
    value: JSON.stringify(next),
    group: 'backup',
    displayName: 'Status Progres Backup & Restore',
    type: 'json',
  });
}

// ======================== AUDIT TRAIL FORENSIK (APPEND-ONLY) ========================
export async function listAuditLogs(actor: AuthUserContext, query: AuditLogQuery) {
  if (!hasAnyPermission(actor, AUDIT_LOG_PERMISSIONS)) {
    throw new ForbiddenError('Anda tidak memiliki izin mengakses Riwayat Aktivitas (Audit Log).');
  }

  const conditions: SQL[] = [];
  if (query.logName) conditions.push(eq(activityLog.logName, query.logName));
  if (query.event) conditions.push(eq(activityLog.event, query.event));
  if (query.causerId) conditions.push(eq(activityLog.causerId, query.causerId));
  if (query.dateFrom) {
    conditions.push(gte(activityLog.createdAt, new Date(`${query.dateFrom}T00:00:00Z`)));
  }
  if (query.dateTo) {
    conditions.push(lte(activityLog.createdAt, new Date(`${query.dateTo}T23:59:59.999Z`)));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(activityLog.description, pattern),
        ilike(activityLog.logName, pattern),
        ilike(activityLog.event, pattern),
        ilike(activityLog.ipAddress, pattern),
      ) as SQL,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows] = await Promise.all([
    db.select({ total: count() }).from(activityLog).where(whereClause),
    db
      .select({
        id: activityLog.id,
        logName: activityLog.logName,
        event: activityLog.event,
        description: activityLog.description,
        subjectType: activityLog.subjectType,
        subjectId: activityLog.subjectId,
        causerId: activityLog.causerId,
        causerName: users.name,
        causerEmail: users.email,
        ipAddress: activityLog.ipAddress,
        userAgent: activityLog.userAgent,
        attributeChanges: activityLog.attributeChanges,
        properties: activityLog.properties,
        createdAt: activityLog.createdAt,
      })
      .from(activityLog)
      .leftJoin(users, eq(activityLog.causerId, users.id))
      .where(whereClause)
      .orderBy(desc(activityLog.createdAt), desc(activityLog.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  const total = Number(countRow[0]?.total ?? 0);
  return {
    items: rows,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

// ======================== SYSTEM HEALTH MONITOR ========================
async function measureDirStats(disk: ManagedStorageDisk): Promise<{
  files: number;
  bytes: number;
}> {
  return measureStorageDiskStats(disk);
}

export async function getSystemHealth(actor: AuthUserContext) {
  if (!hasPermission(actor, PERMISSIONS.SYSTEM_HEALTH_VIEW)) {
    throw new ForbiddenError('Anda tidak memiliki izin melihat Kesehatan Sistem.');
  }

  const dbStart = performance.now();
  const dbInfoRes = await db.execute(sql`SELECT version() AS ver, current_database() AS db_name`);
  const dbLatencyMs = Math.round((performance.now() - dbStart) * 10) / 10;
  const dbRow = (dbInfoRes.rows?.[0] ?? {}) as { ver?: string; db_name?: string };

  const cacheStart = performance.now();
  await cacheClient.set('dms:health:ping', 'ok', 10);
  const pingRes = await cacheClient.get('dms:health:ping');
  const cacheLatencyMs = Math.round((performance.now() - cacheStart) * 10) / 10;

  const [libreOffice, privateStats, publicStats, backupStats] = await Promise.all([
    checkLibreOfficeAvailable(),
    measureDirStats('private'),
    measureDirStats('public'),
    measureDirStats('backups'),
  ]);

  // Disk capacity & writability via managed storage abstraction
  const [diskCapacity, privateWritable, publicWritable] = await Promise.all([
    getStorageDiskCapacity('private'),
    checkStorageDiskWritable('private'),
    checkStorageDiskWritable('public'),
  ]);
  const {
    totalBytes: diskTotalBytes,
    freeBytes: diskFreeBytes,
    usedBytes: diskUsedBytes,
    usedPct: diskUsedPct,
  } = diskCapacity;

  const checkTool = async (cmd: string) => {
    try {
      await execFileAsync(cmd, ['--version'], { timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  };
  const pgDumpAvailable = await checkTool('pg_dump');

  const runtimeModules = [
    { name: 'pg', description: 'Driver PostgreSQL Native', active: true },
    { name: 'drizzle-orm', description: 'Type-Safe SQL ORM', active: true },
    {
      name: 'bullmq',
      description: 'Antrean Pekerjaan Background',
      active: Boolean(env.VALKEY_URL),
    },
    { name: 'sharp', description: 'Kompresi Gambar WebP & Thumbnail', active: true },
    { name: 'exceljs', description: 'Generator Laporan Excel (.xlsx)', active: true },
    { name: 'archiver', description: 'Ekspor Bundel Arsip ZIP', active: true },
    { name: 'pdf-lib', description: 'Stamping QR & Manipulasi PDF', active: true },
    { name: 'pizzip', description: 'Parser & Coalescing DOCX/ZIP', active: true },
    { name: 'zod', description: 'Validasi Skema Input Ketat', active: true },
    { name: 'node:crypto', description: 'Enkripsi TLS, HMAC & SHA-256', active: true },
    { name: 'libreoffice', description: 'Konversi DOCX ke PDF', active: libreOffice.available },
    { name: 'pg_dump', description: 'Backup Database PostgreSQL', active: pgDumpAvailable },
  ];

  const mem = process.memoryUsage();
  const overallHealthy = pingRes === 'ok' && privateWritable && publicWritable;

  return {
    status: overallHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    environment: env.NODE_ENV,
    platform: `${os.platform()} ${os.release()}`,
    cpuCount: os.cpus().length,
    totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeRamMb: Math.round(os.freemem() / (1024 * 1024)),
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: {
      rss: Math.round(mem.rss / (1024 * 1024)),
      heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
      heapTotal: Math.round(mem.heapTotal / (1024 * 1024)),
    },
    database: {
      connected: true,
      name: dbRow.db_name ?? 'dms_univbi',
      version: dbRow.ver ? dbRow.ver.split(' ').slice(0, 2).join(' ') : 'PostgreSQL',
      latencyMs: dbLatencyMs,
    },
    cache: {
      driver: cacheClient.driver,
      healthy: pingRes === 'ok',
      latencyMs: cacheLatencyMs,
      workerMode: env.VALKEY_URL ? 'bullmq_active' : 'local_sync_standby',
    },
    disk: {
      totalBytes: diskTotalBytes,
      freeBytes: diskFreeBytes,
      usedBytes: diskUsedBytes,
      usedPct: diskUsedPct,
      privateWritable,
      publicWritable,
    },
    runtimeModules,
    libreOffice,
    storage: {
      private: privateStats,
      public: publicStats,
      backups: backupStats,
    },
  };
}

// ======================== BACKUP & RESTORE ATOMIK ========================
function assertBackupManage(actor: AuthUserContext) {
  if (!hasPermission(actor, PERMISSIONS.SYSTEM_BACKUP_MANAGE)) {
    throw new ForbiddenError('Anda tidak memiliki izin mengelola Backup Sistem.');
  }
}

export async function getBackupSchedule(): Promise<BackupScheduleConfig> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, BACKUP_SCHEDULE_SETTING_KEY))
    .limit(1);

  if (row?.value) {
    try {
      return backupScheduleSchema.parse(JSON.parse(row.value));
    } catch {
      // fallback default
    }
  }
  return {
    enabled: false,
    frequency: 'daily',
    timeWib: '02:30',
    mode: 'db_only',
    retentionDays: 14,
  };
}

export async function updateBackupSchedule(
  input: BackupScheduleConfig,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  assertBackupManage(actor);

  await db
    .insert(settings)
    .values({
      key: BACKUP_SCHEDULE_SETTING_KEY,
      value: JSON.stringify(input),
      group: 'backup',
      displayName: 'Jadwal Backup Otomatis Sistem',
      type: 'json',
      isPublic: false,
    })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: JSON.stringify(input), updatedAt: new Date() },
    });

  await recordAuditLog({
    logName: 'system_backup',
    event: 'schedule_updated',
    description: `${actor.name} memperbarui jadwal backup otomatis (${input.enabled ? `${input.frequency} ${input.timeWib} WIB` : 'nonaktif'})`,
    newValues: input as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return input;
}

export async function listBackups(actor: AuthUserContext) {
  if (
    !hasAnyPermission(actor, [PERMISSIONS.SYSTEM_BACKUP_MANAGE, PERMISSIONS.SYSTEM_BACKUP_RESTORE])
  ) {
    throw new ForbiddenError('Anda tidak memiliki izin melihat daftar arsip backup.');
  }

  const files = await listStorageRootFiles('backups', '.zip');
  const items = files.map((f) => ({
    fileName: f.name,
    sizeBytes: f.sizeBytes,
    createdAt: f.mtimeIso,
    mode: f.name.includes('-full-') ? 'full' : 'db_only',
  }));

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items;
}

function formatLocalDateIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function escapeSqlLiteral(val: unknown, dataType?: string): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (Buffer.isBuffer(val)) {
    return `'\\x${val.toString('hex')}'::bytea`;
  }
  if (val instanceof Date) {
    if (dataType === 'date') {
      return `'${formatLocalDateIso(val)}'::date`;
    }
    return `'${val.toISOString().replace(/'/g, "''")}'::timestamptz`;
  }
  if (dataType === 'json' || dataType === 'jsonb') {
    const jsonStr = typeof val === 'string' ? val : JSON.stringify(val);
    return `'${jsonStr.replace(/'/g, "''")}'::${dataType}`;
  }
  if (Array.isArray(val)) {
    // PostgreSQL array literal (e.g. text[], integer[])
    const items = val.map((item) => {
      if (item === null || item === undefined) return 'NULL';
      return `"${String(item).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    });
    return `'{${items.join(',')}}'::text[]`;
  }
  if (typeof val === 'object') {
    return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
  }
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function writeLineToStream(
  stream: ReturnType<typeof openLocalWriteStream>,
  line: string,
): Promise<void> {
  if (!stream.write(line)) {
    await new Promise<void>((resolve, reject) => {
      stream.once('drain', resolve);
      stream.once('error', reject);
    });
  }
}

async function generateDatabaseDumpToFile(destSqlPath: string): Promise<{
  tool: 'pg_dump' | 'pg_native_dump';
}> {
  try {
    await execFileAsync(
      'pg_dump',
      [
        '--no-owner',
        '--no-privileges',
        '--clean',
        '--if-exists',
        '--exclude-table-data=sessions',
        '-f',
        destSqlPath,
        env.DATABASE_URL,
      ],
      { maxBuffer: 8 * 1024 * 1024, timeout: 10 * 60_000 },
    );
    return { tool: 'pg_dump' };
  } catch (dumpErr) {
    const errCode = (dumpErr as NodeJS.ErrnoException)?.code;
    const errMsg = dumpErr instanceof Error ? dumpErr.message : '';
    const isBinaryMissing = errCode === 'ENOENT' || errMsg.includes('ENOENT');
    if (!isBinaryMissing) {
      const sanitized = errMsg.replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, 'postgresql://***');
      throw new Error(`pg_dump gagal membuat dump database: ${sanitized}`, { cause: dumpErr });
    }

    // Fallback real SQL data dump streaming ke disk ketika binary pg_dump tidak tersedia di PATH
    const client = await pool.connect();
    const out = openLocalWriteStream(destSqlPath, 'utf8');
    try {
      const tablesRes = await client.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables
         WHERE schemaname = 'public'
           AND tablename NOT IN ('__drizzle_migrations', 'sessions')
         ORDER BY tablename`,
      );
      const tableNames = tablesRes.rows.map((r) => r.tablename);

      const colMetaRes = await client.query<{
        table_name: string;
        column_name: string;
        data_type: string;
        column_default: string | null;
      }>(
        `SELECT table_name, column_name, data_type, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public'
         ORDER BY table_name, ordinal_position`,
      );
      const colTypesByTable = new Map<string, Map<string, string>>();
      const serialCols: Array<{ tableName: string; colName: string }> = [];
      for (const cm of colMetaRes.rows) {
        if (!tableNames.includes(cm.table_name)) continue;
        let map = colTypesByTable.get(cm.table_name);
        if (!map) {
          map = new Map();
          colTypesByTable.set(cm.table_name, map);
        }
        map.set(cm.column_name, cm.data_type);
        if (cm.column_default && cm.column_default.includes('nextval(')) {
          serialCols.push({ tableName: cm.table_name, colName: cm.column_name });
        }
      }

      await writeLineToStream(
        out,
        `-- DMS UNIVBI Native SQL Data Dump\n-- Generated at ${new Date().toISOString()}\nSET session_replication_role = replica;\n\n`,
      );

      // PENTING: Jalankan SATU TRUNCATE sekaligus di awal sebelum INSERT apa pun,
      // agar TRUNCATE ... CASCADE pada tabel parent (mis. users, units) tidak menghapus tabel child yang sudah di-INSERT!
      if (tableNames.length > 0) {
        const quotedAll = tableNames.map((t) => `"${t.replace(/"/g, '""')}"`).join(', ');
        await writeLineToStream(out, `TRUNCATE TABLE ${quotedAll} RESTART IDENTITY CASCADE;\n\n`);
      }

      for (const tablename of tableNames) {
        const quotedTable = `"${tablename.replace(/"/g, '""')}"`;
        const colTypes = colTypesByTable.get(tablename);
        const rowsRes = await client.query<Record<string, unknown>>(`SELECT * FROM ${quotedTable}`);
        if (rowsRes.rows.length > 0) {
          const cols = Object.keys(rowsRes.rows[0]!);
          const colList = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');
          for (const row of rowsRes.rows) {
            const vals = cols.map((c) => escapeSqlLiteral(row[c], colTypes?.get(c))).join(', ');
            await writeLineToStream(
              out,
              `INSERT INTO ${quotedTable} (${colList}) VALUES (${vals});\n`,
            );
          }
          await writeLineToStream(out, '\n');
        }
      }

      // Sinkronisasi ulang seluruh sequence (serial/bigserial) setelah INSERT dengan ID eksplisit
      for (const sc of serialCols) {
        const qt = `"${sc.tableName.replace(/"/g, '""')}"`;
        const qc = `"${sc.colName.replace(/"/g, '""')}"`;
        await writeLineToStream(
          out,
          `SELECT setval(pg_get_serial_sequence('${qt}', '${sc.colName.replace(/'/g, "''")}'), COALESCE((SELECT MAX(${qc}) FROM ${qt}), 1), (SELECT COUNT(*) > 0 FROM ${qt}));\n`,
        );
      }

      await writeLineToStream(out, `\nSET session_replication_role = DEFAULT;\n`);
      await new Promise<void>((resolve, reject) => {
        out.end(() => resolve());
        out.once('error', reject);
      });
      return { tool: 'pg_native_dump' };
    } catch (err) {
      out.destroy();
      throw err;
    } finally {
      client.release();
    }
  }
}

export async function createBackupArchive(
  input: CreateBackupInput,
  actor: AuthUserContext | null,
  meta: ClientMeta,
) {
  if (actor) assertBackupManage(actor);

  const currentJob = await getBackupJobStatus();
  if (currentJob.status === 'processing') {
    throw new ConflictError(
      `Proses ${currentJob.type === 'restore' ? 'restore' : 'backup'} masih berjalan di background. Tunggu hingga selesai.`,
    );
  }

  await setBackupJobStatus({
    status: 'processing',
    type: 'backup',
    progress: 10,
    stage: 'Menyiapkan antrean backup...',
    updatedAt: new Date().toISOString(),
  });

  const actorId = actor?.id ?? 0;
  const queuedId = await enqueueSystemBackupJob({
    mode: input.mode,
    actorId,
    meta,
  });

  if (!queuedId) {
    setImmediate(() => {
      void executeBackupArchiveJob(input.mode, actorId || null, meta).catch((err) => {
        logger.error({ err }, 'Gagal menjalankan background backup');
      });
    });
  }

  return {
    queued: true,
    mode: input.mode,
    message: 'Backup dijadwalkan di background queue.',
  };
}

export async function executeBackupArchiveJob(
  mode: 'db_only' | 'full',
  actorId: number | null,
  meta: ClientMeta,
) {
  const input: CreateBackupInput = { mode };
  const actor = {
    id: actorId ?? 0,
    name: actorId ? `User #${actorId}` : 'Scheduler',
    email: actorId ? `user-${actorId}@system` : 'scheduler@system',
  };

  try {
    await setBackupJobStatus({
      status: 'processing',
      type: 'backup',
      progress: 30,
      stage: 'Melakukan dump database PostgreSQL ke disk sementara...',
      updatedAt: new Date().toISOString(),
    });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `backup-dms-${input.mode}-${timestamp}.zip`;
    const createdAt = new Date().toISOString();

    const result = await withTempWorkspace('dms-univbi-backup-', async (ws) => {
      const sqlPath = path.join(ws.dir, 'database.sql');
      const dump = await generateDatabaseDumpToFile(sqlPath);
      const sqlSha = await computeFileSha256Streaming(sqlPath);

      await setBackupJobStatus({
        status: 'processing',
        type: 'backup',
        progress: 65,
        stage:
          mode === 'full'
            ? 'Mengemas arsip database & storage secara streaming...'
            : 'Mengemas arsip database secara streaming...',
        updatedAt: new Date().toISOString(),
      });

      const manifest = {
        app: 'DMS UNIVBI',
        mode: input.mode,
        dumpTool: dump.tool,
        createdAt,
        createdBy: actor?.email ?? 'scheduler',
        databaseSqlSha256: sqlSha,
      };

      const tempZipPath = path.join(ws.dir, `${fileName}.part`);
      await new Promise<void>((resolve, reject) => {
        const outStream = openLocalWriteStream(tempZipPath);
        const archive = new ZipArchive({ zlib: { level: 6 } });
        outStream.on('close', resolve);
        outStream.on('error', reject);
        archive.on('error', reject);
        archive.pipe(outStream);

        archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
        archive.file(sqlPath, { name: 'database.sql' });

        if (input.mode === 'full') {
          const privDir = resolveStoragePath('private', '.keep').replace(/[\\/]\.keep$/, '');
          const pubDir = resolveStoragePath('public', '.keep').replace(/[\\/]\.keep$/, '');
          archive.directory(privDir, 'storage/private');
          archive.directory(pubDir, 'storage/public');
        }

        void archive.finalize();
      });

      const moved = await moveFileToStorage(tempZipPath, 'backups', fileName);
      return {
        dumpTool: dump.tool,
        sizeBytes: moved.sizeBytes,
      };
    });

    await recordAuditLog({
      logName: 'system_backup',
      event: 'backup_created',
      description: `${actor?.name ?? 'Scheduler'} membuat arsip backup ${fileName} (${input.mode}, ${result.dumpTool})`,
      newValues: {
        fileName,
        mode: input.mode,
        sizeBytes: result.sizeBytes,
        dumpTool: result.dumpTool,
      },
      context: {
        causerId: actor?.id ?? null,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    if (actorId) {
      await db
        .insert(notifications)
        .values({
          type: 'system_backup_completed',
          notifiableType: 'User',
          notifiableId: actorId,
          data: { fileName, mode: input.mode, sizeBytes: result.sizeBytes },
        })
        .catch(() => {});
    }

    await setBackupJobStatus({
      status: 'completed',
      type: 'backup',
      progress: 100,
      stage: `Backup selesai: ${fileName}`,
      fileName,
      updatedAt: new Date().toISOString(),
    });

    return {
      fileName,
      mode: input.mode,
      dumpTool: result.dumpTool,
      sizeBytes: result.sizeBytes,
      createdAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menjalankan backup.';
    await setBackupJobStatus({
      status: 'failed',
      type: 'backup',
      progress: 100,
      stage: 'Backup gagal diproses.',
      error: msg,
      updatedAt: new Date().toISOString(),
    });
    if (actorId) {
      await db
        .insert(notifications)
        .values({
          type: 'system_backup_failed',
          notifiableType: 'User',
          notifiableId: actorId,
          data: { mode: input.mode, error: msg },
        })
        .catch(() => {});
    }
    throw err;
  }
}

export async function downloadBackupArchiveStream(fileName: string, actor: AuthUserContext) {
  assertBackupManage(actor);
  assertSafeArchiveEntry(fileName);
  try {
    const stat = await statStorageFile('backups', fileName);
    return {
      fileName,
      sizeBytes: stat.sizeBytes,
      openStream: (range?: { start?: number; end?: number }) =>
        openStorageReadStream('backups', fileName, range),
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new NotFoundError('Berkas arsip backup tidak ditemukan.');
    }
    throw err;
  }
}

// ======================== RESUMABLE CHUNKED BACKUP UPLOAD ========================
const UPLOAD_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISK_HEADROOM_MULTIPLIER = 2.2;

interface BackupUploadSessionMeta {
  uploadId: string;
  actorId: number;
  fileName: string;
  totalSizeBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  createdAt: string;
}

function formatGigabytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function loadUploadSessionMeta(
  uploadId: string,
  actorId: number,
): Promise<{ sessionDir: string; meta: BackupUploadSessionMeta }> {
  if (!UPLOAD_ID_RE.test(uploadId)) {
    throw new BadRequestError('ID sesi unggah backup tidak valid.');
  }
  const loaded = await readBackupUploadSessionMetaJson(uploadId);
  if (!loaded) {
    throw new NotFoundError('Sesi unggah backup tidak ditemukan atau sudah kedaluwarsa.');
  }

  const meta = JSON.parse(loaded.rawMeta) as BackupUploadSessionMeta;
  if (meta.actorId !== actorId) {
    throw new ForbiddenError('Anda tidak berwenang mengakses sesi unggah backup ini.');
  }
  return { sessionDir: loaded.sessionDir, meta };
}

export async function initBackupChunkedUpload(
  input: InitBackupUploadInput,
  actor: AuthUserContext,
) {
  assertBackupManage(actor);

  const expectedChunks = Math.ceil(input.totalSizeBytes / input.chunkSizeBytes);
  if (input.totalChunks !== expectedChunks) {
    throw new BadRequestError(
      `Jumlah chunk tidak sesuai ukuran berkas (diharapkan ${expectedChunks}, diterima ${input.totalChunks}).`,
    );
  }

  // Pastikan ruang disk server mencukupi (>= 2.2x ukuran berkas untuk staging + ekstraksi restore)
  const capacity = await getStorageDiskCapacity('backups');
  const requiredFreeBytes = Math.ceil(input.totalSizeBytes * DISK_HEADROOM_MULTIPLIER);
  if (capacity.freeBytes > 0 && capacity.freeBytes < requiredFreeBytes) {
    throw new BadRequestError(
      `Ruang disk server tidak mencukupi. Tersisa ${formatGigabytes(capacity.freeBytes)}, dibutuhkan minimal ${formatGigabytes(requiredFreeBytes)} (2,2x ukuran arsip agar aman untuk proses restore).`,
    );
  }

  // Bersihkan sesi terbengkalai (> 6 jam) secara non-blocking
  void cleanupStaleBackupUploadDirs().catch(() => undefined);

  const uploadId = crypto.randomUUID();
  const sessionMeta: BackupUploadSessionMeta = {
    uploadId,
    actorId: actor.id,
    fileName: input.fileName,
    totalSizeBytes: input.totalSizeBytes,
    chunkSizeBytes: input.chunkSizeBytes,
    totalChunks: input.totalChunks,
    createdAt: new Date().toISOString(),
  };

  await createBackupUploadSessionFiles(uploadId, JSON.stringify(sessionMeta, null, 2));

  return {
    uploadId,
    chunkSizeBytes: input.chunkSizeBytes,
    totalChunks: input.totalChunks,
    maxRetriesPerChunk: 3,
  };
}

export async function receiveBackupUploadChunk(
  uploadId: string,
  chunkIndex: number,
  chunkBuffer: Buffer,
  actor: AuthUserContext,
) {
  assertBackupManage(actor);

  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
    throw new BadRequestError('Indeks chunk tidak valid.');
  }

  const { sessionDir, meta } = await loadUploadSessionMeta(uploadId, actor.id);
  if (chunkIndex >= meta.totalChunks) {
    throw new BadRequestError(
      `Indeks chunk (${chunkIndex}) melebihi total chunk (${meta.totalChunks}).`,
    );
  }

  const isLastChunk = chunkIndex === meta.totalChunks - 1;
  const expectedLength = isLastChunk
    ? meta.totalSizeBytes - chunkIndex * meta.chunkSizeBytes
    : meta.chunkSizeBytes;

  if (chunkBuffer.byteLength !== expectedLength) {
    throw new BadRequestError(
      `Ukuran chunk #${chunkIndex} tidak sesuai (diharapkan ${expectedLength} byte, diterima ${chunkBuffer.byteLength} byte).`,
    );
  }

  const offset = chunkIndex * meta.chunkSizeBytes;
  await writeBackupUploadChunkAtOffset(sessionDir, chunkIndex, offset, chunkBuffer);

  return {
    uploadId,
    chunkIndex,
    receivedBytes: chunkBuffer.byteLength,
  };
}

export async function completeBackupChunkedUpload(
  uploadId: string,
  actor: AuthUserContext,
  reqMeta: ClientMeta,
) {
  assertBackupManage(actor);
  const { sessionDir, meta } = await loadUploadSessionMeta(uploadId, actor.id);

  try {
    // Verifikasi seluruh chunk 0..totalChunks-1 sudah lengkap
    const { receivedChunkNames, partSizeBytes, partPath } =
      await inspectBackupUploadSessionState(sessionDir);
    const receivedSet = new Set(receivedChunkNames);
    for (let i = 0; i < meta.totalChunks; i++) {
      if (!receivedSet.has(String(i))) {
        throw new BadRequestError(
          `Bagian berkas belum lengkap (chunk #${i + 1} dari ${meta.totalChunks} belum diterima).`,
        );
      }
    }

    if (partSizeBytes !== meta.totalSizeBytes) {
      throw new BadRequestError(
        `Ukuran berkas hasil penggabungan tidak cocok (${partSizeBytes} vs ${meta.totalSizeBytes} byte).`,
      );
    }

    // Validasi keamanan & struktur ZIP secara streaming (magic bytes, anti Zip-Slip, anti symlink, anti Zip-Bomb, wajib database.sql)
    const validated = await validateBackupZipFileStreaming(partPath);

    // Pastikan ukuran isi setelah diekstrak tidak menghabiskan sisa disk server
    const diskCap = await getStorageDiskCapacity('backups');
    if (
      diskCap.freeBytes > 0 &&
      validated.totalUncompressedBytes > Math.floor(diskCap.freeBytes * 0.85)
    ) {
      throw new BadRequestError(
        `Ukuran isi arsip setelah diekstrak (${formatGigabytes(validated.totalUncompressedBytes)}) terlalu besar dibanding sisa disk server (${formatGigabytes(diskCap.freeBytes)}).`,
      );
    }

    const finalFileName = buildSafeUploadedBackupFileName(meta.fileName, validated.inferredMode);
    const moved = await moveFileToStorage(partPath, 'backups', finalFileName);

    await recordAuditLog({
      logName: 'system_backup',
      event: 'backup_uploaded',
      description: `${actor.name} mengunggah arsip backup eksternal ${finalFileName} (${validated.inferredMode}, ${formatGigabytes(moved.sizeBytes)})`,
      newValues: {
        fileName: finalFileName,
        originalFileName: meta.fileName,
        mode: validated.inferredMode,
        sizeBytes: moved.sizeBytes,
        entryCount: validated.entryCount,
        storageFileCount: validated.storageFileCount,
      },
      context: { causerId: actor.id, ipAddress: reqMeta.ipAddress, userAgent: reqMeta.userAgent },
    });

    return {
      fileName: finalFileName,
      sizeBytes: moved.sizeBytes,
      mode: validated.inferredMode,
      entryCount: validated.entryCount,
      storageFileCount: validated.storageFileCount,
    };
  } finally {
    await removeBackupUploadSessionDir(sessionDir);
  }
}

export async function abortBackupChunkedUpload(uploadId: string, actor: AuthUserContext) {
  assertBackupManage(actor);
  const { sessionDir } = await loadUploadSessionMeta(uploadId, actor.id);
  await removeBackupUploadSessionDir(sessionDir);
  return { aborted: true, uploadId };
}

export async function deleteBackupArchive(
  fileName: string,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  assertBackupManage(actor);
  assertSafeArchiveEntry(fileName);
  await deleteStorageFile('backups', fileName);

  await recordAuditLog({
    logName: 'system_backup',
    event: 'backup_deleted',
    description: `${actor.name} menghapus arsip backup ${fileName}`,
    oldValues: { fileName },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

/**
 * Restore Atomik (`super_admin` / `system.backup_restore`):
 * 1. Verifikasi `currentPassword` user aktif.
 * 2. Validasi seluruh entri ZIP dengan `assertSafeArchiveEntry` (anti Zip-Slip & file berbahaya).
 * 3. Jalankan `psql -1 -v ON_ERROR_STOP=1` dalam 1 transaksi atomik.
 */
export async function restoreBackupArchive(
  input: RestoreBackupInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  if (!hasPermission(actor, PERMISSIONS.SYSTEM_BACKUP_RESTORE)) {
    throw new ForbiddenError('Anda tidak memiliki izin melakukan Restore database.');
  }

  const currentJob = await getBackupJobStatus();
  if (currentJob.status === 'processing') {
    throw new ConflictError(
      `Proses ${currentJob.type === 'backup' ? 'backup' : 'restore'} masih berjalan di background. Tunggu hingga selesai.`,
    );
  }

  // 1. Verifikasi currentPassword secara sinkron sebelum masuk antrean
  const [cred] = await db
    .select({ password: accounts.password })
    .from(accounts)
    .where(and(eq(accounts.userId, actor.id), eq(accounts.providerId, 'credential')))
    .limit(1);

  if (!cred?.password) {
    throw new UnauthorizedError('Kredensial akun tidak ditemukan untuk verifikasi kata sandi.');
  }
  const passwordValid = await verifyPassword({
    hash: cred.password,
    password: input.currentPassword,
  });
  if (!passwordValid) {
    throw new UnauthorizedError('Kata sandi konfirmasi tidak sesuai. Restore dibatalkan.');
  }

  // 2. Pastikan berkas ada & aman sebelum masuk antrean (stat 0 byte RAM)
  assertSafeArchiveEntry(input.fileName);
  try {
    await statStorageFile('backups', input.fileName);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new NotFoundError('Berkas arsip backup tidak ditemukan.');
    }
    throw err;
  }

  await setBackupJobStatus({
    status: 'processing',
    type: 'restore',
    progress: 15,
    stage: `Menyiapkan restore ${input.fileName}...`,
    fileName: input.fileName,
    updatedAt: new Date().toISOString(),
  });

  const queuedId = await enqueueSystemRestoreJob({
    fileName: input.fileName,
    actorId: actor.id,
    meta,
  });

  if (!queuedId) {
    setImmediate(() => {
      void executeRestoreArchiveJob(input.fileName, actor.id, meta).catch((err) => {
        logger.error({ err }, 'Gagal menjalankan background restore');
      });
    });
  }

  return {
    queued: true,
    fileName: input.fileName,
    message: 'Restore dijadwalkan di background queue.',
  };
}

export async function executeRestoreArchiveJob(
  fileName: string,
  actorId: number,
  meta: ClientMeta,
) {
  const input = { fileName };
  const actor = { id: actorId, name: `User #${actorId}` };

  // Validasi & ekstrak arsip ZIP secara streaming (hemat RAM untuk arsip multi-GB)
  try {
    await setBackupJobStatus({
      status: 'processing',
      type: 'restore',
      progress: 30,
      stage: `Memvalidasi arsip ${input.fileName} secara streaming...`,
      fileName: input.fileName,
      updatedAt: new Date().toISOString(),
    });
    assertSafeArchiveEntry(input.fileName);
    const stat = await statStorageFile('backups', input.fileName);
    const archiveInfo = await validateBackupZipFileStreaming(stat.absPath);

    // Simpan sesi login aktif agar admin tidak otomatis logout setelah reset schema
    const activeSessionsSnapshot = await findActiveSessionsSnapshot();

    const dbUrl = new URL(env.DATABASE_URL);
    const pgEnv: NodeJS.ProcessEnv = {
      // eslint-disable-next-line no-restricted-syntax -- mewarisi PATH OS untuk eksekusi binary psql tanpa mengekspos DATABASE_URL di argumen CLI
      ...process.env,
      PGHOST: dbUrl.hostname,
      PGPORT: dbUrl.port || '5432',
      PGUSER: decodeURIComponent(dbUrl.username),
      PGPASSWORD: decodeURIComponent(dbUrl.password),
      PGDATABASE: dbUrl.pathname.replace(/^\//, ''),
    };

    await setBackupJobStatus({
      status: 'processing',
      type: 'restore',
      progress: 45,
      stage: 'Mengekstrak & memulihkan database PostgreSQL secara atomik...',
      fileName: input.fileName,
      updatedAt: new Date().toISOString(),
    });

    await withTempWorkspace('dms-univbi-restore-', async (ws) => {
      try {
        const sqlFilePath = path.join(ws.dir, 'database.sql');
        await extractBackupDatabaseSqlStreaming(stat.absPath, sqlFilePath);
        try {
          await execFileAsync('psql', ['-1', '-v', 'ON_ERROR_STOP=1', '-f', sqlFilePath], {
            env: pgEnv,
            timeout: 15 * 60_000,
            maxBuffer: 32 * 1024 * 1024,
          });
        } catch (psqlErr) {
          const code = (psqlErr as NodeJS.ErrnoException)?.code;
          const msg = psqlErr instanceof Error ? psqlErr.message : '';
          if (code === 'ENOENT' || msg.includes('ENOENT')) {
            // Fallback atomik via driver pg native ketika binary psql tidak tersedia di PATH
            const effectiveSql = await readLocalUtf8File(sqlFilePath);
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(effectiveSql);
              await client.query('COMMIT');
            } catch (pgErr) {
              await client.query('ROLLBACK').catch(() => {});
              throw pgErr;
            } finally {
              client.release();
            }
          } else {
            throw psqlErr;
          }
        }
      } catch (err) {
        const rawDetail = err instanceof Error ? err.message : 'Gagal menjalankan restore database';
        const detail = rawDetail.replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, 'postgresql://***');
        throw new BadRequestError(
          `Restore atomik gagal dan seluruh perubahan di-rollback: ${detail}`,
        );
      }
    });

    // Pastikan tabel sessions selalu ada (pengaman untuk arsip backup lama sebelum --exclude-table-data=sessions)
    await pool
      .query(
        `CREATE TABLE IF NOT EXISTS "sessions" (
          "id" text PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
          "token" text NOT NULL UNIQUE,
          "expires_at" timestamp with time zone NOT NULL,
          "ip_address" varchar(45),
          "user_agent" text,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        );`,
      )
      .catch((err) => {
        logger.warn({ err }, 'Gagal memastikan tabel sessions pasca restore');
      });

    // Pulihkan kembali sesi aktif secara best-effort (non-fatal bila gagal; admin cukup login ulang)
    if (activeSessionsSnapshot.length > 0) {
      try {
        const restoredUserIds = new Set(
          (await db.select({ id: users.id }).from(users)).map((u) => u.id),
        );
        const validSessions = activeSessionsSnapshot.filter((s) => restoredUserIds.has(s.userId));
        if (validSessions.length > 0) {
          await db.insert(sessions).values(validSessions).onConflictDoNothing();
        }
      } catch (sessionErr) {
        logger.warn(
          { err: sessionErr },
          'Sesi aktif tidak dapat dipulihkan otomatis pasca restore; pengguna perlu login ulang',
        );
      }
    }

    // Pulihkan berkas fisik (storage/private & storage/public) secara streaming bila arsip merupakan Full Backup
    await setBackupJobStatus({
      status: 'processing',
      type: 'restore',
      progress: 70,
      stage: archiveInfo.hasStorageEntries
        ? `Memulihkan ${archiveInfo.storageFileCount} berkas fisik storage secara streaming...`
        : 'Memeriksa berkas fisik storage...',
      fileName: input.fileName,
      updatedAt: new Date().toISOString(),
    });

    if (archiveInfo.hasStorageEntries) {
      await extractBackupStorageEntriesStreaming(
        stat.absPath,
        archiveInfo.storageFileCount,
        async (extracted, total) => {
          const pct = Math.min(95, 70 + Math.round((extracted / Math.max(1, total)) * 25));
          await setBackupJobStatus({
            status: 'processing',
            type: 'restore',
            progress: pct,
            stage: `Memulihkan berkas storage (${extracted}/${total})...`,
            fileName: input.fileName,
            updatedAt: new Date().toISOString(),
          });
        },
      );
    }

    await recordAuditLog({
      logName: 'system_backup',
      event: 'backup_restored',
      description: `${actor.name} berhasil melakukan restore atomik dari arsip ${input.fileName}`,
      newValues: { fileName: input.fileName },
      context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });

    await db
      .insert(notifications)
      .values({
        type: 'system_restore_completed',
        notifiableType: 'User',
        notifiableId: actorId,
        data: { fileName: input.fileName },
      })
      .catch(() => {});

    await setBackupJobStatus({
      status: 'completed',
      type: 'restore',
      progress: 100,
      stage: `Restore selesai dari ${input.fileName}`,
      fileName: input.fileName,
      updatedAt: new Date().toISOString(),
    });

    return { restored: true, fileName: input.fileName };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menjalankan restore.';
    await setBackupJobStatus({
      status: 'failed',
      type: 'restore',
      progress: 100,
      stage: 'Restore gagal diproses.',
      fileName: input.fileName,
      error: msg,
      updatedAt: new Date().toISOString(),
    });
    await db
      .insert(notifications)
      .values({
        type: 'system_restore_failed',
        notifiableType: 'User',
        notifiableId: actorId,
        data: { fileName: input.fileName, error: msg },
      })
      .catch(() => {});
    throw err;
  }
}

export async function getLastScheduledBackupRun(): Promise<ScheduledBackupLastRun | null> {
  const row = await findSettingRowByKey(BACKUP_LAST_RUN_SETTING_KEY);
  if (!row?.value) return null;
  try {
    const parsed = JSON.parse(row.value) as Partial<ScheduledBackupLastRun>;
    if (
      typeof parsed.slotKey === 'string' &&
      typeof parsed.runDateWib === 'string' &&
      typeof parsed.executedAt === 'string' &&
      typeof parsed.fileName === 'string' &&
      (parsed.mode === 'db_only' || parsed.mode === 'full')
    ) {
      return parsed as ScheduledBackupLastRun;
    }
    return null;
  } catch {
    return null;
  }
}

async function setLastScheduledBackupRun(data: ScheduledBackupLastRun): Promise<void> {
  await upsertSettingValue({
    key: BACKUP_LAST_RUN_SETTING_KEY,
    value: JSON.stringify(data),
    group: 'backup',
    displayName: 'Riwayat Eksekusi Backup Terjadwal Terakhir',
    type: 'json',
  });
}

export async function runScheduledBackupEvaluation() {
  const [schedule, lastRun, jobStatus] = await Promise.all([
    getBackupSchedule(),
    getLastScheduledBackupRun(),
    getBackupJobStatus(),
  ]);

  const evaluation = evaluateBackupScheduleDue(schedule, new Date(), lastRun);
  if (!evaluation.shouldRun || !evaluation.slotKey || !evaluation.runDateWib) {
    return {
      skipped: true,
      reason: evaluation.reason ?? 'outside_schedule_window',
      currentWib: evaluation.currentWib,
      schedule: {
        enabled: schedule.enabled,
        frequency: schedule.frequency,
        timeWib: schedule.timeWib,
      },
    };
  }

  if (jobStatus?.status === 'processing') {
    return {
      skipped: true,
      reason: 'job_in_progress',
      currentWib: evaluation.currentWib,
    };
  }

  const created = await executeBackupArchiveJob(schedule.mode, null, {
    ipAddress: '127.0.0.1',
    userAgent: 'bullmq-scheduler',
  });

  await setLastScheduledBackupRun({
    slotKey: evaluation.slotKey,
    runDateWib: evaluation.runDateWib,
    executedAt: created.createdAt,
    fileName: created.fileName,
    mode: schedule.mode,
  });

  // Retensi: hapus arsip lebih tua dari retentionDays
  const cutoffMs = Date.now() - schedule.retentionDays * 24 * 60 * 60 * 1000;
  const pruned = await pruneStorageRootFiles('backups', {
    cutoffMs,
    extension: '.zip',
    keepFileName: created.fileName,
  });

  return {
    skipped: false,
    slotKey: evaluation.slotKey,
    currentWib: evaluation.currentWib,
    created,
    pruned,
  };
}

// ======================== USER NOTIFICATIONS ========================
export async function listUserNotifications(actor: AuthUserContext) {
  const rows = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.notifiableType, 'User'), eq(notifications.notifiableId, actor.id)))
    .orderBy(desc(notifications.createdAt))
    .limit(30);

  const unreadCount = rows.filter((r) => r.readAt === null).length;
  return { items: rows, unreadCount };
}

export async function markNotificationRead(id: string, actor: AuthUserContext) {
  await db
    .update(notifications)
    .set({ readAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(notifications.id, id),
        eq(notifications.notifiableType, 'User'),
        eq(notifications.notifiableId, actor.id),
      ),
    );
}

export async function markAllNotificationsRead(actor: AuthUserContext) {
  await db
    .update(notifications)
    .set({ readAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(notifications.notifiableType, 'User'),
        eq(notifications.notifiableId, actor.id),
        isNull(notifications.readAt),
      ),
    );
}

export async function deleteUserNotification(id: string, actor: AuthUserContext) {
  await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.id, id),
        eq(notifications.notifiableType, 'User'),
        eq(notifications.notifiableId, actor.id),
      ),
    );
}
