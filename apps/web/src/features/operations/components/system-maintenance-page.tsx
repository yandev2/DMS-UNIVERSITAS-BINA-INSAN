import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Activity,
  Clock,
  Cpu,
  Database,
  Download,
  HardDrive,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { PERMISSIONS, type BackupScheduleConfig } from '@dms/shared';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { JobProgressCard } from '@/components/shared/job-progress-card';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { ShineStatCard } from '@/components/shared/shine-stat-card';
import { StatusBadge } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { TimePicker } from '@/components/ui/time-picker';
import { useCurrentUserQuery } from '@/features/auth/api';
import { BackupUploadCard } from '@/features/operations/components/backup-upload-card';
import {
  getBackupDownloadUrl,
  useBackupsQuery,
  useCreateBackupMutation,
  useDeleteBackupMutation,
  useRestoreBackupMutation,
  useSystemHealthQuery,
  useTriggerSchedulerMutation,
  useUpdateBackupScheduleMutation,
  type BackupArchiveItem,
} from '@/features/operations/api';
import { hasAnyClientPermission, hasClientPermission } from '@/lib/rbac';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}j ${m}m ${s}d`;
}

interface RestoreDialogProps {
  fileName: string | null;
  isLoading: boolean;
  onClose: () => void;
  onConfirm: (fileName: string, currentPassword: string) => Promise<void>;
}

function AtomicRestoreDialog({ fileName, isLoading, onClose, onConfirm }: RestoreDialogProps) {
  const [password, setPassword] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (fileName) {
      setPassword('');
      setErrMsg(null);
    }
  }, [fileName]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fileName) return;
    if (!password) {
      setErrMsg('Kata sandi akun Super Admin wajib diisi.');
      return;
    }
    setErrMsg(null);
    try {
      await onConfirm(fileName, password);
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Restore gagal dijalankan.');
    }
  };

  return (
    <FormDialog
      open={Boolean(fileName)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Konfirmasi Restore Atomik"
      description={fileName ? `Arsip target: ${fileName}` : undefined}
      widthClassName="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Operasi ini menjalankan transaksi pemulihan atomik (otomatis rollback bila terjadi
            galat) serta memvalidasi seluruh entri ZIP anti Zip-Slip. Masukkan kata sandi Super
            Admin Anda untuk melanjutkan.
          </span>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="restore-password">Kata Sandi Super Admin Saat Ini</Label>
          <Input
            id="restore-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan kata sandi verifikasi..."
            autoComplete="current-password"
            required
          />
        </div>

        {errMsg ? <p className="text-xs text-destructive">{errMsg}</p> : null}

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Batal
          </Button>
          <Button type="submit" variant="destructive" disabled={isLoading}>
            {isLoading ? 'Menjalankan Restore...' : 'Jalankan Restore Atomik'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}

export function SystemMaintenancePage() {
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;
  const canViewHealth = hasClientPermission(user, PERMISSIONS.SYSTEM_HEALTH_VIEW);
  const canManageBackup = hasClientPermission(user, PERMISSIONS.SYSTEM_BACKUP_MANAGE);
  const canRestoreBackup = hasClientPermission(user, PERMISSIONS.SYSTEM_BACKUP_RESTORE);
  const canViewBackupTab = canManageBackup || canRestoreBackup;
  const canRunScheduler = hasAnyClientPermission(user, [
    PERMISSIONS.SYSTEM_HEALTH_VIEW,
    PERMISSIONS.SYSTEM_BACKUP_MANAGE,
  ]);

  const [tabOverride, setTabOverride] = useState<'health' | 'backup' | null>(null);
  const activeTab: 'health' | 'backup' =
    tabOverride === 'health' && canViewHealth
      ? 'health'
      : tabOverride === 'backup' && canViewBackupTab
        ? 'backup'
        : canViewHealth
          ? 'health'
          : 'backup';
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);
  const [healthAutoPoll, setHealthAutoPoll] = useState(false);
  const [runtimeTab, setRuntimeTab] = useState<'all' | 'security' | 'performance'>('all');
  const [moduleFilter, setModuleFilter] = useState<'all' | 'active' | 'missing'>('all');
  const [moduleSearch, setModuleSearch] = useState('');

  useEffect(() => {
    if (!healthAutoPoll) return;
    const t = window.setInterval(() => void healthQuery.refetch(), 5000);
    return () => window.clearInterval(t);
  }, [healthAutoPoll]);

  const handleCopyHealthJson = async () => {
    if (!health) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(health, null, 2));
      setFeedback({
        type: 'success',
        text: 'Snapshot JSON kesehatan sistem disalin ke clipboard.',
      });
    } catch {
      setFeedback({ type: 'error', text: 'Gagal menyalin JSON ke clipboard.' });
    }
  };

  const healthQuery = useSystemHealthQuery();
  const backupsQuery = useBackupsQuery();
  const createBackupMutation = useCreateBackupMutation();
  const updateScheduleMutation = useUpdateBackupScheduleMutation();
  const deleteBackupMutation = useDeleteBackupMutation();
  const restoreBackupMutation = useRestoreBackupMutation();
  const triggerSchedulerMutation = useTriggerSchedulerMutation();

  const [scheduleDraft, setScheduleDraft] = useState<BackupScheduleConfig | null>(null);
  const effectiveSchedule: BackupScheduleConfig = scheduleDraft ??
    backupsQuery.data?.schedule ?? {
      enabled: false,
      frequency: 'daily',
      timeWib: '02:30',
      mode: 'db_only',
      retentionDays: 14,
    };

  const handleRunScheduler = async (
    jobName: 'expiry-reminders' | 'cleanup-exports' | 'scheduled-backup',
  ) => {
    setFeedback(null);
    try {
      const result = await triggerSchedulerMutation.mutateAsync(jobName);
      setFeedback({
        type: 'success',
        text: `Scheduler '${jobName}' selesai dijalankan: ${JSON.stringify(result)}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menjalankan scheduler.',
      });
    }
  };

  const jobStatus = backupsQuery.data?.jobStatus;
  const isJobProcessing = jobStatus?.status === 'processing';
  const isBackupProcessing = isJobProcessing && jobStatus?.type === 'backup';
  const isRestoreProcessing = isJobProcessing && jobStatus?.type === 'restore';

  const handleCreateBackup = async (mode: 'db_only' | 'full') => {
    setFeedback(null);
    try {
      await createBackupMutation.mutateAsync({ mode });
      void backupsQuery.refetch();
      setFeedback({
        type: 'success',
        text: `Backup (${mode === 'full' ? 'Full Backup' : 'DB Only'}) dijadwalkan di background queue.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat backup.',
      });
    }
  };

  const handleSaveSchedule = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const saved = await updateScheduleMutation.mutateAsync(effectiveSchedule);
      setScheduleDraft(saved);
      setFeedback({
        type: 'success',
        text: 'Jadwal backup otomatis berhasil disimpan.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan jadwal backup.',
      });
    }
  };

  const health = healthQuery.data;
  const archives = useMemo(() => backupsQuery.data?.archives ?? [], [backupsQuery.data?.archives]);

  const [backupSearch, setBackupSearch] = useState('');
  const [backupModeFilter, setBackupModeFilter] = useState<'' | 'db_only' | 'full'>('');
  const [backupPage, setBackupPage] = useState(1);
  const backupPageSize = 10;

  const filteredArchives = useMemo(() => {
    const term = backupSearch.trim().toLowerCase();
    return archives.filter((arc) => {
      if (backupModeFilter && arc.mode !== backupModeFilter) return false;
      if (term && !arc.fileName.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [archives, backupSearch, backupModeFilter]);

  const pagedArchives = useMemo(() => {
    const start = (backupPage - 1) * backupPageSize;
    return filteredArchives.slice(start, start + backupPageSize);
  }, [filteredArchives, backupPage]);

  const backupColumns = useMemo<ColumnDef<DmsTableFeatures, BackupArchiveItem, unknown>[]>(
    () => [
      {
        accessorKey: 'fileName',
        header: 'Nama Berkas Arsip',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="max-w-[260px] truncate font-mono text-xs font-semibold text-foreground sm:max-w-[320px]">
              {row.original.fileName}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {new Date(row.original.createdAt).toLocaleString('id-ID')}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'mode',
        header: 'Mode',
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.mode === 'full' ? 'FULL BACKUP' : 'DB ONLY'}
            tone={row.original.mode === 'full' ? 'info' : 'neutral'}
          />
        ),
      },
      {
        accessorKey: 'sizeBytes',
        header: 'Ukuran',
        cell: ({ row }) => (
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {formatBytes(row.original.sizeBytes)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => (
          <TableRowActions
            className="w-full"
            actions={[
              {
                key: 'download',
                label: 'Unduh arsip backup',
                icon: Download,
                tone: 'primary',
                hidden: !canManageBackup,
                href: getBackupDownloadUrl(row.original.fileName),
              },
              {
                key: 'restore',
                label: 'Restore Atomik',
                icon: RotateCcw,
                tone: 'warning',
                hidden: !canRestoreBackup,
                disabled: isJobProcessing,
                onClick: () => setRestoreTarget(row.original.fileName),
              },
              {
                key: 'delete',
                label: `Hapus ${row.original.fileName}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !canManageBackup,
                disabled: isJobProcessing,
                onClick: () => setDeleteTarget(row.original.fileName),
              },
            ]}
          />
        ),
      },
    ],
    [canManageBackup, canRestoreBackup, isJobProcessing],
  );

  const tabItems = [
    ...(canViewHealth
      ? [{ id: 'health' as const, label: 'Health & Scheduler', icon: Activity }]
      : []),
    ...(canViewBackupTab
      ? [{ id: 'backup' as const, label: 'Backup & Restore', icon: Database }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kesehatan Sistem, Scheduler & Backup Atomik"
        description="Pemantauan runtime API, database PostgreSQL, Cache/Valkey, LibreOffice, jadwal BullMQ WIB, serta cadangan & pemulihan atomik."
        actions={
          tabItems.length > 0 ? (
            <SegmentedTabs<'health' | 'backup'>
              ariaLabel="Tab Kesehatan Sistem dan Backup"
              value={activeTab}
              onChange={setTabOverride}
              items={tabItems}
            />
          ) : null
        }
      />

      {feedback ? (
        <AutoAlert type={feedback.type} message={feedback.text} onClose={() => setFeedback(null)} />
      ) : null}

      {activeTab === 'health' ? (
        <div className="space-y-6">
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={healthQuery.isFetching}
              onClick={() => void healthQuery.refetch()}
            >
              <RefreshCw className={`h-4 w-4 ${healthQuery.isFetching ? 'animate-spin' : ''}`} />
              Uji Ulang Kesehatan
            </Button>
          </div>

          {healthQuery.isPending ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              Memeriksa kesehatan layanan...
            </div>
          ) : healthQuery.isError ? (
            <AutoAlert type="error" message={healthQuery.error.message} />
          ) : health ? (
            <>
              {/* Top Status Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3.5 shadow-2xs">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                      health.status === 'healthy'
                        ? 'border-success-border bg-success-bg text-success-fg'
                        : 'border-warning-border bg-warning-bg text-warning-fg'
                    }`}
                  >
                    <Activity className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span>Status Keseluruhan Server</span>
                      <StatusBadge
                        tone={health.status === 'healthy' ? 'success' : 'warning'}
                        label={health.status === 'healthy' ? 'Sehat' : 'Perlu Perhatian'}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Pemeriksaan terakhir pukul{' '}
                      {new Date(health.timestamp).toLocaleTimeString('id-ID')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant={healthAutoPoll ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setHealthAutoPoll((v) => !v)}
                  >
                    Auto-Poll: {healthAutoPoll ? 'Aktif (5d)' : 'Mati'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={healthQuery.isFetching}
                    onClick={() => void healthQuery.refetch()}
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${healthQuery.isFetching ? 'animate-spin' : ''}`}
                    />
                    Probe Ulang
                  </Button>
                </div>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <ShineStatCard
                  primaryColor="var(--color-emerald-500)"
                  secondaryColor="var(--color-sky-400)"
                >
                  <CardHeader className="flex flex-row items-center justify-between pb-1">
                    <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                      Database
                    </CardDescription>
                    <StatusBadge
                      tone={health.database.connected ? 'success' : 'danger'}
                      label={health.database.connected ? 'Terhubung' : 'Terputus'}
                    />
                  </CardHeader>
                  <CardContent className="space-y-1">
                    <div className="text-lg font-bold">PGSQL</div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{health.database.name ?? 'dms_univbi'}</span>
                      <span className="font-mono font-semibold text-foreground">
                        {health.database.latencyMs} ms
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">
                      Versi: {health.database.version ?? 'PostgreSQL'}
                    </p>
                  </CardContent>
                </ShineStatCard>

                <ShineStatCard>
                  <CardHeader className="flex flex-row items-center justify-between pb-1">
                    <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                      Cache Store
                    </CardDescription>
                    <StatusBadge
                      tone={health.cache.healthy ? 'success' : 'danger'}
                      label={health.cache.healthy ? 'Aktif' : 'Gagal'}
                    />
                  </CardHeader>
                  <CardContent className="space-y-1">
                    <div className="text-lg font-bold uppercase">{health.cache.driver}</div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Latensi Baca/Tulis</span>
                      <span className="font-mono font-semibold text-foreground">
                        {health.cache.latencyMs} ms
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">Probe set/get terverifikasi</p>
                  </CardContent>
                </ShineStatCard>

                <ShineStatCard
                  primaryColor="var(--color-indigo-500)"
                  secondaryColor="var(--color-sky-400)"
                >
                  <CardHeader className="flex flex-row items-center justify-between pb-1">
                    <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                      Antrean Pekerjaan
                    </CardDescription>
                    <StatusBadge
                      tone={health.cache.workerMode === 'bullmq_active' ? 'success' : 'info'}
                      label={health.cache.workerMode === 'bullmq_active' ? 'BullMQ' : 'Standby'}
                    />
                  </CardHeader>
                  <CardContent className="space-y-1">
                    <div className="text-lg font-bold">
                      {health.cache.workerMode === 'bullmq_active'
                        ? 'REDIS / BULLMQ'
                        : 'IN-PROCESS'}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      LibreOffice: {health.libreOffice.available ? 'Siap' : 'Fallback'}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {health.libreOffice.version ?? 'Ekspor & Backup berjalan di background'}
                    </p>
                  </CardContent>
                </ShineStatCard>

                <ShineStatCard
                  primaryColor="var(--color-amber-500)"
                  secondaryColor="var(--color-violet-500)"
                >
                  <CardHeader className="flex flex-row items-center justify-between pb-1">
                    <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                      Storage &amp; Disk
                    </CardDescription>
                    <StatusBadge
                      tone={health.disk?.privateWritable ? 'success' : 'danger'}
                      label={health.disk?.privateWritable ? 'Writable' : 'Read-Only'}
                    />
                  </CardHeader>
                  <CardContent className="space-y-1.5">
                    <div className="text-lg font-bold">
                      {health.disk ? `${formatBytes(health.disk.freeBytes)} Tersisa` : 'Aktif'}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-info"
                        style={{ width: `${Math.min(100, health.disk?.usedPct ?? 0)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Terpakai {health.disk?.usedPct ?? 0}% • Kapasitas{' '}
                      {health.disk ? formatBytes(health.disk.totalBytes) : '-'}
                    </p>
                  </CardContent>
                </ShineStatCard>
              </div>

              {/* 2 Middle Cards: Penyimpanan & Konfigurasi Runtime */}
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <HardDrive className="h-4 w-4 text-primary" />
                      Penyimpanan &amp; Kapasitas Disk
                    </CardTitle>
                    <CardDescription>
                      Partisi server, izin tulis direktori, dan ringkasan berkas tersimpan.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="text-[11px] text-muted-foreground">Terpakai</div>
                        <div className="text-sm font-bold">
                          {health.disk ? formatBytes(health.disk.usedBytes) : '-'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="text-[11px] text-muted-foreground">Tersedia</div>
                        <div className="text-sm font-bold text-success-fg">
                          {health.disk ? formatBytes(health.disk.freeBytes) : '-'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="text-[11px] text-muted-foreground">Kapasitas</div>
                        <div className="text-sm font-bold">
                          {health.disk ? formatBytes(health.disk.totalBytes) : '-'}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between rounded border border-border px-3 py-2">
                        <span>
                          Izin Tulis storage/private ({health.storage.private.files} berkas)
                        </span>
                        <StatusBadge
                          tone={health.disk?.privateWritable ? 'success' : 'danger'}
                          label={health.disk?.privateWritable ? 'Dapat Ditulis' : 'Ditolak'}
                        />
                      </div>
                      <div className="flex items-center justify-between rounded border border-border px-3 py-2">
                        <span>
                          Izin Tulis storage/public ({health.storage.public.files} berkas)
                        </span>
                        <StatusBadge
                          tone={health.disk?.publicWritable ? 'success' : 'danger'}
                          label={health.disk?.publicWritable ? 'Dapat Ditulis' : 'Ditolak'}
                        />
                      </div>
                      <div className="flex items-center justify-between rounded border border-border px-3 py-2">
                        <span>Backup Archives ({health.storage.backups.files} berkas)</span>
                        <span className="font-mono font-semibold">
                          {formatBytes(health.storage.backups.bytes)}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-start justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Cpu className="h-4 w-4 text-primary" />
                        Konfigurasi Runtime &amp; Node.js
                      </CardTitle>
                      <CardDescription>
                        Parameter lingkungan, keamanan, dan performa server.
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => void handleCopyHealthJson()}
                    >
                      Salin JSON
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'Semua' },
                          { id: 'security', label: 'Keamanan' },
                          { id: 'performance', label: 'Performa' },
                        ] as const
                      ).map((t) => (
                        <Button
                          key={t.id}
                          type="button"
                          size="sm"
                          variant={runtimeTab === t.id ? 'default' : 'outline'}
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setRuntimeTab(t.id)}
                        >
                          {t.label}
                        </Button>
                      ))}
                    </div>
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {runtimeTab !== 'performance' ? (
                        <>
                          <div className="flex justify-between px-3 py-2">
                            <span className="text-muted-foreground">Versi Node.js</span>
                            <span className="font-semibold">{health.nodeVersion}</span>
                          </div>
                          <div className="flex justify-between px-3 py-2">
                            <span className="text-muted-foreground">Environment Aplikasi</span>
                            <span className="font-semibold uppercase">
                              {health.environment ?? 'production'}
                            </span>
                          </div>
                          <div className="flex justify-between px-3 py-2">
                            <span className="text-muted-foreground">Sistem Operasi &amp; CPU</span>
                            <span className="font-semibold">
                              {health.platform ?? '-'} ({health.cpuCount ?? 1} Cores)
                            </span>
                          </div>
                        </>
                      ) : null}
                      {runtimeTab !== 'security' ? (
                        <>
                          <div className="flex justify-between px-3 py-2">
                            <span className="text-muted-foreground">
                              Memori Proses (RSS / Heap)
                            </span>
                            <span className="font-semibold">
                              {health.memoryMb.rss} MB / {health.memoryMb.heapUsed} MB
                            </span>
                          </div>
                          <div className="flex justify-between px-3 py-2">
                            <span className="text-muted-foreground">
                              RAM Server (Tersedia / Total)
                            </span>
                            <span className="font-semibold">
                              {health.freeRamMb ?? 0} MB / {health.totalRamMb ?? 0} MB
                            </span>
                          </div>
                          <div className="flex justify-between px-3 py-2">
                            <span className="text-muted-foreground">Uptime &amp; Zona Waktu</span>
                            <span className="font-semibold">
                              {formatUptime(health.uptimeSeconds)} • Asia/Jakarta
                            </span>
                          </div>
                        </>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Bottom Card: Modul Runtime & Dependensi Kritis */}
              {health.runtimeModules ? (
                <Card>
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle>Modul Runtime &amp; Dependensi Kritis</CardTitle>
                      <CardDescription>
                        {health.runtimeModules.filter((m) => m.active).length} aktif dari{' '}
                        {health.runtimeModules.length} modul yang dipantau
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { id: 'all', label: `Semua (${health.runtimeModules.length})` },
                          {
                            id: 'active',
                            label: `Aktif (${health.runtimeModules.filter((m) => m.active).length})`,
                          },
                          {
                            id: 'missing',
                            label: `Hilang (${health.runtimeModules.filter((m) => !m.active).length})`,
                          },
                        ] as const
                      ).map((f) => (
                        <Button
                          key={f.id}
                          type="button"
                          size="sm"
                          variant={moduleFilter === f.id ? 'default' : 'outline'}
                          className="h-8 px-2.5 text-xs"
                          onClick={() => setModuleFilter(f.id)}
                        >
                          {f.label}
                        </Button>
                      ))}
                      <Input
                        value={moduleSearch}
                        onChange={(e) => setModuleSearch(e.target.value)}
                        placeholder="Cari modul..."
                        className="h-8 w-44 text-xs"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {health.runtimeModules
                        .filter((m) => {
                          if (moduleFilter === 'active' && !m.active) return false;
                          if (moduleFilter === 'missing' && m.active) return false;
                          if (
                            moduleSearch.trim() &&
                            !m.name.toLowerCase().includes(moduleSearch.toLowerCase()) &&
                            !m.description.toLowerCase().includes(moduleSearch.toLowerCase())
                          ) {
                            return false;
                          }
                          return true;
                        })
                        .map((m) => (
                          <div
                            key={m.name}
                            className={`flex items-start justify-between gap-2 rounded-lg border p-3 ${
                              m.active
                                ? 'border-border bg-card'
                                : 'border-destructive/40 bg-destructive/5'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-mono text-xs font-semibold">
                                {m.name}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {m.description}
                              </div>
                            </div>
                            <StatusBadge
                              tone={m.active ? 'success' : 'danger'}
                              label={m.active ? 'Aktif' : 'Hilang'}
                            />
                          </div>
                        ))}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              <div className="grid gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-primary" />
                      BullMQ Job Schedulers (WIB / Asia/Jakarta)
                    </CardTitle>
                    <CardDescription>
                      Berjalan otomatis di produksi saat VALKEY_URL aktif; dapat dipicu manual oleh
                      Super Admin kapan saja.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {(
                      [
                        {
                          id: 'expiry-reminders',
                          title: 'Pengingat Kadaluarsa Dokumen',
                          cron: 'Setiap hari 07:00 WIB (H-90, H-30, H-7, Expired)',
                        },
                        {
                          id: 'cleanup-exports',
                          title: 'Pembersihan Ekspor Massal (> 24 Jam)',
                          cron: 'Setiap hari 02:00 WIB',
                        },
                        {
                          id: 'scheduled-backup',
                          title: 'Evaluasi Jadwal Backup Otomatis',
                          cron: 'Setiap 5 menit (*/5 * * * * WIB) — eksekusi sesuai frekuensi & jam',
                        },
                      ] as const
                    ).map((job) => (
                      <div
                        key={job.id}
                        className="flex items-center justify-between gap-3 rounded border border-border p-3"
                      >
                        <div>
                          <div className="text-xs font-semibold text-foreground">{job.title}</div>
                          <div className="text-[11px] text-muted-foreground">{job.cron}</div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0 gap-1"
                          disabled={!canRunScheduler || triggerSchedulerMutation.isPending}
                          onClick={() => void handleRunScheduler(job.id)}
                        >
                          <Play className="h-3.5 w-3.5" />
                          Jalankan
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {canManageBackup ? (
            <div className="space-y-4 lg:col-span-5">
              <Card>
                <CardHeader>
                  <CardTitle>Buat Backup Manual Sekarang</CardTitle>
                  <CardDescription>
                    Menghasilkan arsip ZIP berisi dump SQL PostgreSQL + manifest SHA-256.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  <Button
                    disabled={createBackupMutation.isPending || isJobProcessing}
                    onClick={() => void handleCreateBackup('db_only')}
                  >
                    {createBackupMutation.isPending || isBackupProcessing
                      ? 'Memproses...'
                      : 'Backup Database (DB Only)'}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={createBackupMutation.isPending || isJobProcessing}
                    onClick={() => void handleCreateBackup('full')}
                  >
                    {createBackupMutation.isPending || isBackupProcessing
                      ? 'Memproses...'
                      : 'Full Backup (DB + Storage)'}
                  </Button>
                </CardContent>
              </Card>

              <BackupUploadCard
                disabled={isJobProcessing}
                onUploaded={(res) => {
                  void backupsQuery.refetch();
                  setFeedback({
                    type: 'success',
                    text: `Arsip eksternal ${res.fileName} (${res.mode === 'full' ? 'Full Backup' : 'DB Only'}, ${formatBytes(res.sizeBytes)}) berhasil diunggah & terverifikasi. Siap di-restore dari daftar arsip.`,
                  });
                }}
                onError={(msg) => setFeedback({ type: 'error', text: msg })}
                onRefreshArchives={() => {
                  void backupsQuery.refetch();
                }}
              />

              <Card>
                <CardHeader>
                  <CardTitle>Jadwal Backup Otomatis</CardTitle>
                  <CardDescription>
                    Disimpan di tabel <code>settings</code> dan dievaluasi setiap 5 menit (WIB) oleh
                    worker agar berjalan tepat pada hari &amp; jam yang dikonfigurasi.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={(e) => void handleSaveSchedule(e)} className="space-y-3">
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={effectiveSchedule.enabled}
                        onChange={(e) =>
                          setScheduleDraft({ ...effectiveSchedule, enabled: e.target.checked })
                        }
                      />
                      Aktifkan Backup Terjadwal Otomatis
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="bk-freq">Frekuensi</Label>
                        <Select
                          id="bk-freq"
                          value={effectiveSchedule.frequency}
                          onChange={(e) =>
                            setScheduleDraft({
                              ...effectiveSchedule,
                              frequency: e.target.value as 'daily' | 'weekly',
                            })
                          }
                        >
                          <option value="daily">Harian</option>
                          <option value="weekly">Mingguan (Minggu)</option>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="bk-time">Jam (WIB)</Label>
                        <TimePicker
                          id="bk-time"
                          aria-label="Jam backup otomatis (WIB)"
                          value={effectiveSchedule.timeWib}
                          onChange={(nextTime) =>
                            setScheduleDraft({ ...effectiveSchedule, timeWib: nextTime })
                          }
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="bk-mode">Mode Arsip</Label>
                        <Select
                          id="bk-mode"
                          value={effectiveSchedule.mode}
                          onChange={(e) =>
                            setScheduleDraft({
                              ...effectiveSchedule,
                              mode: e.target.value as 'db_only' | 'full',
                            })
                          }
                        >
                          <option value="db_only">Database Only</option>
                          <option value="full">Full (DB + Berkas)</option>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="bk-ret">Retensi (Hari)</Label>
                        <Input
                          id="bk-ret"
                          type="number"
                          min={1}
                          max={365}
                          value={effectiveSchedule.retentionDays}
                          onChange={(e) =>
                            setScheduleDraft({
                              ...effectiveSchedule,
                              retentionDays: Number(e.target.value) || 14,
                            })
                          }
                        />
                      </div>
                    </div>

                    {effectiveSchedule.enabled ? (
                      <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        <div>
                          Jadwal aktif:{' '}
                          <span className="font-semibold text-foreground">
                            {effectiveSchedule.frequency === 'weekly'
                              ? 'Setiap Minggu'
                              : 'Setiap Hari'}{' '}
                            pukul {effectiveSchedule.timeWib} WIB
                          </span>{' '}
                          ({effectiveSchedule.mode === 'full' ? 'Full Backup' : 'Database Only'},
                          retensi {effectiveSchedule.retentionDays} hari).
                        </div>
                        {backupsQuery.data?.lastScheduledRun ? (
                          <div className="mt-1 truncate">
                            Terakhir jalan otomatis:{' '}
                            <span className="font-medium text-foreground">
                              {new Date(
                                backupsQuery.data.lastScheduledRun.executedAt,
                              ).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}{' '}
                              WIB
                            </span>{' '}
                            ({backupsQuery.data.lastScheduledRun.fileName})
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <Button
                      type="submit"
                      size="sm"
                      className="gap-1.5"
                      disabled={updateScheduleMutation.isPending}
                    >
                      <Save className="h-4 w-4" />
                      Simpan Jadwal
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          ) : null}

          <Card className={canManageBackup ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <CardHeader>
              <CardTitle>Daftar Arsip Backup Tersedia</CardTitle>
              <CardDescription>
                Unduh salinan lokal, hapus arsip lama, atau lakukan Restore Atomik.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isJobProcessing && jobStatus ? (
                <JobProgressCard
                  title={
                    isRestoreProcessing
                      ? `Sedang Memproses Restore (${jobStatus.fileName ?? ''})`
                      : 'Sedang Memproses Backup Sistem'
                  }
                  stage={jobStatus.stage || 'Memproses di background queue...'}
                  progress={jobStatus.progress || 15}
                />
              ) : null}
              <TableFilterBar
                searchValue={backupSearch}
                onSearchChange={(val) => {
                  setBackupSearch(val);
                  setBackupPage(1);
                }}
                searchPlaceholder="Cari nama berkas arsip backup..."
                activeFilterCount={(backupSearch.trim() ? 1 : 0) + (backupModeFilter ? 1 : 0)}
                onReset={() => {
                  setBackupSearch('');
                  setBackupModeFilter('');
                  setBackupPage(1);
                }}
                resultSummary={`${filteredArchives.length} dari ${archives.length} arsip`}
                filterModalTitle="Filter Arsip Backup"
                filterModalDescription="Saring daftar arsip cadangan berdasarkan mode pencadangan."
                filterModalCount={backupModeFilter ? 1 : 0}
                filterModalWidthClassName="max-w-md"
                onResetModalFilters={() => {
                  setBackupModeFilter('');
                  setBackupPage(1);
                }}
                filterModalContent={
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-backup-mode">Mode Backup</Label>
                    <Select
                      id="filter-backup-mode"
                      value={backupModeFilter}
                      onChange={(e) => {
                        setBackupModeFilter(e.target.value as '' | 'db_only' | 'full');
                        setBackupPage(1);
                      }}
                    >
                      <option value="">Semua Mode</option>
                      <option value="db_only">Database Only</option>
                      <option value="full">Full Backup</option>
                    </Select>
                  </div>
                }
              />

              {backupsQuery.isError ? (
                <AutoAlert type="error" message={backupsQuery.error.message} />
              ) : null}

              <ServerDataTable
                caption="Daftar Arsip Backup Tersedia"
                columns={backupColumns}
                data={pagedArchives}
                isLoading={backupsQuery.isPending}
                emptyMessage={
                  archives.length === 0
                    ? 'Belum ada arsip backup tersimpan.'
                    : 'Tidak ada arsip backup yang sesuai filter.'
                }
                page={backupPage}
                limit={backupPageSize}
                total={filteredArchives.length}
                onPageChange={setBackupPage}
              />
            </CardContent>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Arsip Backup?"
        description={`Berkas backup "${deleteTarget ?? ''}" akan dihapus permanen dari penyimpanan server.`}
        confirmLabel="Hapus Permanen"
        destructive
        isLoading={deleteBackupMutation.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteBackupMutation.mutateAsync(deleteTarget);
            setFeedback({ type: 'success', text: `Arsip ${deleteTarget} berhasil dihapus.` });
          } catch (err) {
            setFeedback({
              type: 'error',
              text: err instanceof Error ? err.message : 'Gagal menghapus arsip.',
            });
          } finally {
            setDeleteTarget(null);
          }
        }}
      />

      <AtomicRestoreDialog
        fileName={restoreTarget}
        isLoading={restoreBackupMutation.isPending}
        onClose={() => setRestoreTarget(null)}
        onConfirm={async (fileName, currentPassword) => {
          const res = await restoreBackupMutation.mutateAsync({ fileName, currentPassword });
          setFeedback({ type: 'success', text: res.message });
        }}
      />
    </div>
  );
}
