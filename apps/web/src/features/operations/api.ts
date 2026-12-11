import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES,
  BACKUP_UPLOAD_MAX_BYTES,
  type BackupScheduleConfig,
  type CreateBackupInput,
  type CreateBulkExportInput,
  type RestoreBackupInput,
} from '@dms/shared';
import { API_BASE_URL } from '@/lib/env';

export const operationsQueryKeys = {
  dashboard: (year?: number, month?: number) =>
    ['admin', 'dashboard', year ?? 'now', month ?? 'all'] as const,
  exports: ['admin', 'exports'] as const,
  auditLogs: (params: Record<string, string | number | undefined>) =>
    ['admin', 'audit-logs', params] as const,
  systemHealth: ['admin', 'system', 'health'] as const,
  backups: ['admin', 'system', 'backups'] as const,
};

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Permintaan gagal (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody.error?.message) message = errBody.error.message;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

// ======================== DASHBOARD 2 ZONA ========================
export interface DashboardData {
  cacheDriver: 'redis' | 'memory';
  zoneTop: {
    shortcuts: Array<{ id: number; title: string; url: string }>;
    alerts: {
      myTurnIncoming: number;
      pendingHumasOutgoing: number;
      pendingResearchPermits: number;
      pendingMyApprovals: number;
    };
    pendingApprovals: Array<{
      documentId: number;
      title: string;
      unitCode: string;
      approverRole: string;
      stepOrder: number;
      createdAt: string;
    }>;
    radar: {
      incomingMissingPdf: number;
      outgoingWaitingSignature: number;
      documentsWaitingSignature: number;
      documentsExpiringSoon30d: number;
      documentsExpired: number;
    };
  };
  zoneAnalytics: {
    cached: boolean;
    year: number;
    month: number | null;
    documentOverview: {
      total: number;
      approved: number;
      pending: number;
      revision: number;
      confidential: number;
    };
    lifecycleStats: Record<string, number>;
    annualPublishedChart: Array<{ month: number; label: string; count: number }>;
    postPeriodOverview: {
      daily: number;
      weekly: number;
      monthly: number;
      pendingReview: number;
    };
    unitActivityChart: {
      scope: 'global' | 'subtree' | 'unit';
      totals: {
        documents: number;
        incomingLetters: number;
        outgoingLetters: number;
        all: number;
      };
      units: Array<{
        unitId: number;
        unitCode: string;
        unitName: string;
        documents: number;
        incomingLetters: number;
        outgoingLetters: number;
        total: number;
      }>;
    } | null;
  };
}

export function useDashboardQuery(year?: number, month?: number) {
  return useQuery({
    queryKey: operationsQueryKeys.dashboard(year, month),
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (year) qs.set('year', String(year));
      if (month) qs.set('month', String(month));
      const queryStr = qs.toString();
      const res = await fetchJson<{ data: DashboardData }>(
        `/api/v1/dashboard${queryStr ? `?${queryStr}` : ''}`,
      );
      return res.data;
    },
  });
}

// ======================== BULK EXPORTS ========================
export interface BulkExportItem {
  id: number;
  uuid: string;
  userId: number;
  userName: string;
  moduleType: string;
  totalFiles: number;
  zipFileName: string;
  fileSizeBytes: number;
  status: string;
  expiresAt: string;
  downloadedAt: string | null;
  createdAt: string;
  isExpired: boolean;
}

export function getBulkExportDownloadUrl(uuid: string): string {
  return `${API_BASE_URL}/api/v1/exports/${encodeURIComponent(uuid)}/download`;
}

export function useBulkExportsQuery() {
  return useQuery({
    queryKey: operationsQueryKeys.exports,
    queryFn: async () => {
      const res = await fetchJson<{ data: BulkExportItem[] }>('/api/v1/exports');
      return res.data;
    },
    refetchInterval: (query) =>
      (query.state.data ?? []).some((item) => item.status === 'processing') ? 2500 : false,
  });
}

export function useCreateBulkExportMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateBulkExportInput) => {
      const res = await fetchJson<{ data: BulkExportItem }>('/api/v1/exports', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.exports });
    },
  });
}

export function useDeleteBulkExportMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (uuid: string) => {
      return fetchJson<{ data: { deleted: boolean } }>(`/api/v1/exports/${uuid}`, {
        method: 'DELETE',
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.exports });
    },
  });
}

export function usePurgeExpiredBulkExportsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetchJson<{ data: { deletedRows: number; deletedFiles: number } }>(
        '/api/v1/exports/expired/purge',
        { method: 'DELETE' },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.exports });
    },
  });
}

// ======================== AUDIT TRAIL FORENSIK ========================
export interface AuditLogItem {
  id: number;
  logName: string;
  event: string;
  description: string;
  subjectType: string | null;
  subjectId: number | null;
  causerId: number | null;
  causerName: string | null;
  causerEmail: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  attributeChanges: {
    old?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
  } | null;
  properties: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogFilter {
  page: number;
  limit?: number;
  q?: string;
  logName?: string;
  event?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useAuditLogsQuery(params: AuditLogFilter) {
  return useQuery({
    queryKey: operationsQueryKeys.auditLogs({ ...params }),
    queryFn: async () => {
      const qs = new URLSearchParams();
      qs.set('page', String(params.page));
      qs.set('limit', String(params.limit ?? 20));
      if (params.q) qs.set('q', params.q);
      if (params.logName) qs.set('logName', params.logName);
      if (params.event) qs.set('event', params.event);
      if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
      if (params.dateTo) qs.set('dateTo', params.dateTo);
      return fetchJson<{
        data: AuditLogItem[];
        meta: { page: number; limit: number; total: number; totalPages: number };
      }>(`/api/v1/system/audit-logs?${qs.toString()}`);
    },
  });
}

// ======================== SYSTEM HEALTH & BACKUP ========================
export interface SystemHealthData {
  status: string;
  timestamp: string;
  nodeVersion: string;
  environment?: string;
  platform?: string;
  cpuCount?: number;
  totalRamMb?: number;
  freeRamMb?: number;
  uptimeSeconds: number;
  memoryMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
  database: {
    connected: boolean;
    name?: string;
    version?: string;
    latencyMs: number;
  };
  cache: {
    driver: 'redis' | 'memory';
    healthy: boolean;
    latencyMs: number;
    workerMode: 'bullmq_active' | 'local_sync_standby';
  };
  disk?: {
    totalBytes: number;
    freeBytes: number;
    usedBytes: number;
    usedPct: number;
    privateWritable: boolean;
    publicWritable: boolean;
  };
  runtimeModules?: Array<{
    name: string;
    description: string;
    active: boolean;
  }>;
  libreOffice: {
    available: boolean;
    version: string | null;
  };
  storage: {
    private: { files: number; bytes: number };
    public: { files: number; bytes: number };
    backups: { files: number; bytes: number };
  };
}

export interface BackupArchiveItem {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  mode: string;
}

export function getBackupDownloadUrl(fileName: string): string {
  return `${API_BASE_URL}/api/v1/system/backups/${encodeURIComponent(fileName)}/download`;
}

export function useSystemHealthQuery() {
  return useQuery({
    queryKey: operationsQueryKeys.systemHealth,
    queryFn: async () => {
      const res = await fetchJson<{ data: SystemHealthData }>('/api/v1/system/health');
      return res.data;
    },
  });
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

export interface ScheduledBackupLastRun {
  slotKey: string;
  runDateWib: string;
  executedAt: string;
  fileName: string;
  mode: 'db_only' | 'full';
}

export function useBackupsQuery() {
  return useQuery({
    queryKey: operationsQueryKeys.backups,
    queryFn: async () => {
      const res = await fetchJson<{
        data: {
          archives: BackupArchiveItem[];
          schedule: BackupScheduleConfig;
          jobStatus?: SystemBackupJobStatus;
          lastScheduledRun?: ScheduledBackupLastRun | null;
        };
      }>('/api/v1/system/backups');
      return res.data;
    },
    refetchInterval: (query) =>
      query.state.data?.jobStatus?.status === 'processing' ? 2000 : false,
  });
}

export function useCreateBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateBackupInput) => {
      const res = await fetchJson<{ data: Record<string, unknown> }>('/api/v1/system/backups', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.backups });
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.systemHealth });
    },
  });
}

export function useUpdateBackupScheduleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: BackupScheduleConfig) => {
      const res = await fetchJson<{ data: BackupScheduleConfig }>(
        '/api/v1/system/backups/schedule',
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.backups });
    },
  });
}

export function useDeleteBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (fileName: string) => {
      return fetchJson<{ data: { deleted: boolean } }>(
        `/api/v1/system/backups/${encodeURIComponent(fileName)}`,
        { method: 'DELETE' },
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.backups });
      void qc.invalidateQueries({ queryKey: operationsQueryKeys.systemHealth });
    },
  });
}

export function useRestoreBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: RestoreBackupInput) => {
      const res = await fetchJson<{
        data: { restored: boolean; fileName: string; message: string };
      }>('/api/v1/system/backups/restore', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries();
    },
  });
}

export function useTriggerSchedulerMutation() {
  return useMutation({
    mutationFn: async (jobName: 'expiry-reminders' | 'cleanup-exports' | 'scheduled-backup') => {
      const res = await fetchJson<{ data: Record<string, unknown> }>(
        `/api/v1/system/scheduler/run/${jobName}`,
        { method: 'POST' },
      );
      return res.data;
    },
  });
}

export interface BackupUploadProgress {
  phase: 'init' | 'uploading' | 'verifying';
  uploadedBytes: number;
  totalBytes: number;
  chunkIndex: number;
  totalChunks: number;
  percent: number;
  bytesPerSecond: number;
}

export interface UploadedBackupResult {
  fileName: string;
  sizeBytes: number;
  mode: 'db_only' | 'full';
  entryCount: number;
  storageFileCount: number;
}

async function readUploadError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) return body.error.message;
  } catch {
    // ignore JSON parse failure
  }
  return `${fallback} (HTTP ${res.status})`;
}

async function abortServerUploadSession(uploadId: string): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/v1/system/backups/upload/${encodeURIComponent(uploadId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
  } catch {
    // Abaikan kegagalan cleanup jaringan saat abort
  }
}

/**
 * Mengunggah berkas arsip backup eksternal (.zip) secara Resumable Chunked Upload (5 MB/chunk).
 * Mendukung berkas hingga 10 GB, auto-retry 3x per chunk untuk kegagalan jaringan/5xx,
 * progress real-time, serta pembatalan bersih melalui AbortSignal.
 */
export async function uploadBackupArchiveChunked(
  file: File,
  options: {
    onProgress?: (progress: BackupUploadProgress) => void;
    signal?: AbortSignal;
  } = {},
): Promise<UploadedBackupResult> {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    throw new Error('Berkas backup wajib berformat .zip.');
  }
  if (file.size <= 0) {
    throw new Error('Berkas backup tidak boleh kosong (0 byte).');
  }
  if (file.size > BACKUP_UPLOAD_MAX_BYTES) {
    throw new Error(
      'Ukuran berkas melebihi batas unggah browser (10 GB). Gunakan transfer langsung server-to-server (rsync).',
    );
  }

  const chunkSizeBytes = BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES;
  const totalChunks = Math.ceil(file.size / chunkSizeBytes);
  const startedAt = Date.now();

  options.onProgress?.({
    phase: 'init',
    uploadedBytes: 0,
    totalBytes: file.size,
    chunkIndex: 0,
    totalChunks,
    percent: 0,
    bytesPerSecond: 0,
  });

  const initRes = await fetch(`${API_BASE_URL}/api/v1/system/backups/upload/init`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      totalSizeBytes: file.size,
      chunkSizeBytes,
      totalChunks,
    }),
    signal: options.signal,
  });

  if (!initRes.ok) {
    throw new Error(await readUploadError(initRes, 'Gagal memulai sesi unggah backup'));
  }

  const initBody = (await initRes.json()) as {
    data: {
      uploadId: string;
      chunkSizeBytes: number;
      totalChunks: number;
      maxRetriesPerChunk: number;
    };
  };
  const { uploadId, maxRetriesPerChunk } = initBody.data;
  const maxRetries = Math.max(1, maxRetriesPerChunk ?? 3);

  try {
    for (let idx = 0; idx < totalChunks; idx++) {
      if (options.signal?.aborted) {
        throw new DOMException('Unggahan dibatalkan oleh pengguna.', 'AbortError');
      }

      const start = idx * chunkSizeBytes;
      const end = Math.min(file.size, start + chunkSizeBytes);
      const chunkBlob = file.slice(start, end);

      let attempt = 0;
      while (true) {
        attempt++;
        try {
          const chunkRes = await fetch(
            `${API_BASE_URL}/api/v1/system/backups/upload/${encodeURIComponent(uploadId)}/chunk/${idx}`,
            {
              method: 'PUT',
              credentials: 'include',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: chunkBlob,
              signal: options.signal,
            },
          );

          if (!chunkRes.ok) {
            const isRetryable =
              chunkRes.status >= 500 || chunkRes.status === 408 || chunkRes.status === 429;
            const errMsg = await readUploadError(chunkRes, `Gagal mengunggah bagian #${idx + 1}`);
            if (isRetryable && attempt < maxRetries) {
              await new Promise((r) => window.setTimeout(r, attempt * 1000));
              continue;
            }
            throw new Error(errMsg);
          }
          break;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            throw err;
          }
          if (attempt < maxRetries) {
            await new Promise((r) => window.setTimeout(r, attempt * 1000));
            continue;
          }
          throw err;
        }
      }

      const uploadedBytes = end;
      const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
      const percent = Math.min(98, Math.round((uploadedBytes / file.size) * 98));
      options.onProgress?.({
        phase: 'uploading',
        uploadedBytes,
        totalBytes: file.size,
        chunkIndex: idx + 1,
        totalChunks,
        percent,
        bytesPerSecond: Math.round(uploadedBytes / elapsedSec),
      });
    }

    options.onProgress?.({
      phase: 'verifying',
      uploadedBytes: file.size,
      totalBytes: file.size,
      chunkIndex: totalChunks,
      totalChunks,
      percent: 99,
      bytesPerSecond: 0,
    });

    const completeRes = await fetch(
      `${API_BASE_URL}/api/v1/system/backups/upload/${encodeURIComponent(uploadId)}/complete`,
      {
        method: 'POST',
        credentials: 'include',
        signal: options.signal,
      },
    );

    if (!completeRes.ok) {
      throw new Error(await readUploadError(completeRes, 'Validasi arsip backup gagal'));
    }

    const completeBody = (await completeRes.json()) as { data: UploadedBackupResult };
    return completeBody.data;
  } catch (err) {
    await abortServerUploadSession(uploadId);
    throw err;
  }
}

// ======================== USER NOTIFICATIONS ========================
export interface UserNotificationItem {
  id: string;
  type: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export function useNotificationsQuery() {
  return useQuery({
    queryKey: ['admin', 'notifications'] as const,
    queryFn: async () => {
      const res = await fetchJson<{
        data: { items: UserNotificationItem[]; unreadCount: number };
      }>('/api/v1/system/notifications');
      return res.data;
    },
    refetchInterval: 15000,
  });
}

export function useMarkNotificationReadMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return fetchJson<{ data: { updated: boolean } }>(
        `/api/v1/system/notifications/${encodeURIComponent(id)}/read`,
        { method: 'PATCH' },
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
  });
}

export function useMarkAllNotificationsReadMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return fetchJson<{ data: { updated: boolean } }>('/api/v1/system/notifications/read-all', {
        method: 'PATCH',
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
  });
}

export function useDeleteNotificationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return fetchJson<{ data: { deleted: boolean } }>(
        `/api/v1/system/notifications/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
  });
}
