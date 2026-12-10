import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BackupScheduleConfig,
  CreateBackupInput,
  CreateBulkExportInput,
  RestoreBackupInput,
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

export function useBackupsQuery() {
  return useQuery({
    queryKey: operationsQueryKeys.backups,
    queryFn: async () => {
      const res = await fetchJson<{
        data: {
          archives: BackupArchiveItem[];
          schedule: BackupScheduleConfig;
          jobStatus?: SystemBackupJobStatus;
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
