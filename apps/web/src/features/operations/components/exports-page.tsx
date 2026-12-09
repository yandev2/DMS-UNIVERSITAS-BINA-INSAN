import { useMemo, useState, type FormEvent } from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import {
  Archive,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ACCREDITATION_INSTRUMENTS,
  DOCUMENT_STATUSES,
  INCOMING_LETTER_STATUSES,
  LETTER_PRIORITIES,
  OUTGOING_LETTER_STATUSES,
  PERMISSIONS,
  VISIBILITY_LEVELS,
  type AccreditationInstrument,
  type BorangSourceType,
  type ExportFormat,
  type ExportModuleType,
  type LetterPriority,
  type VisibilityLevel,
} from '@dms/shared';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { JobProgressCard } from '@/components/shared/job-progress-card';
import { PageHeader } from '@/components/shared/page-header';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { StatusBadge } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useCurrentUserQuery } from '@/features/auth/api';
import { hasAnyClientPermission, hasClientPermission, isSuperAdminUser } from '@/lib/rbac';
import {
  useAcademicYearsQuery,
  useAccreditationCriteriaQuery,
  useDocumentCategoriesQuery,
  useUnitsQuery,
} from '@/features/master/api';
import {
  getBulkExportDownloadUrl,
  useBulkExportsQuery,
  useCreateBulkExportMutation,
  useDeleteBulkExportMutation,
  usePurgeExpiredBulkExportsMutation,
  type BulkExportItem,
} from '@/features/operations/api';

const MODULE_OPTIONS: ReadonlyArray<{ value: ExportModuleType; label: string; desc: string }> = [
  {
    value: 'documents',
    label: 'E-Arsip Dokumen',
    desc: 'Dokumen resmi beserta metadata & berkas PDF aktif',
  },
  {
    value: 'incoming_letters',
    label: 'Surat Masuk',
    desc: 'Agenda surat masuk beserta disposisi & lampiran',
  },
  {
    value: 'outgoing_letters',
    label: 'Surat Keluar',
    desc: 'Agenda surat keluar beserta nomor & berkas final',
  },
  {
    value: 'borang',
    label: 'Bank Data Borang',
    desc: 'Bukti borang akreditasi lintas 9 instrumen',
  },
];

const MODULE_LABELS: Record<string, string> = {
  documents: 'E-Arsip Dokumen',
  incoming_letters: 'Surat Masuk',
  outgoing_letters: 'Surat Keluar',
  borang: 'Bank Data Borang',
};

const DOC_STATUS_LABELS: Record<string, string> = {
  draft: 'Draf',
  pending: 'Menunggu Persetujuan',
  revision: 'Perlu Revisi',
  waiting_signature: 'Menunggu TTD Basah',
  approved: 'Disetujui / Resmi',
  rejected: 'Ditolak',
  expired: 'Kedaluwarsa',
  archived: 'Diarsipkan',
};

const INCOMING_STATUS_LABELS: Record<string, string> = {
  in_progress: 'Sedang Diproses / Disposisi',
  completed: 'Selesai',
};

const OUTGOING_STATUS_LABELS: Record<string, string> = {
  pending_humas: 'Antrean Review Humas',
  revision: 'Perlu Revisi',
  waiting_signature: 'Menunggu TTD Basah',
  published: 'Terbit / Arsip Resmi',
  rejected: 'Ditolak',
};

const VISIBILITY_LABELS: Record<string, string> = {
  internal: 'Internal Unit',
  public: 'Publik',
  confidential: 'Rahasia (Confidential)',
};

const PRIORITY_LABELS: Record<string, string> = {
  biasa: 'Biasa',
  penting: 'Penting',
  segera: 'Segera',
  rahasia: 'Rahasia',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExportsPage() {
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;
  const isSuper = isSuperAdminUser(user);

  const canZipGlobal = hasClientPermission(user, PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP);
  const canZipBorang =
    canZipGlobal || hasClientPermission(user, PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP);
  const hasUniversalExcel = hasAnyClientPermission(user, [
    PERMISSIONS.DOCUMENT_EXPORT_EXCEL,
    PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP,
  ]);

  const availableModules = useMemo(
    () =>
      MODULE_OPTIONS.filter((opt) => {
        if (isSuper || hasUniversalExcel) return true;
        if (opt.value === 'documents') {
          return hasClientPermission(user, PERMISSIONS.DOCUMENT_EXPORT_EXCEL);
        }
        if (opt.value === 'incoming_letters') {
          return hasClientPermission(user, PERMISSIONS.INCOMING_LETTER_EXPORT_EXCEL);
        }
        if (opt.value === 'outgoing_letters') {
          return hasClientPermission(user, PERMISSIONS.OUTGOING_LETTER_EXPORT_EXCEL);
        }
        if (opt.value === 'borang') {
          return (
            hasClientPermission(user, PERMISSIONS.BORANG_EXPORT_EXCEL) ||
            hasClientPermission(user, PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP)
          );
        }
        return false;
      }),
    [user, isSuper, hasUniversalExcel],
  );

  const [selectedModule, setSelectedModule] = useState<ExportModuleType>('documents');
  const moduleType: ExportModuleType = availableModules.some((m) => m.value === selectedModule)
    ? selectedModule
    : (availableModules[0]?.value ?? 'documents');

  const canExcelSelected = useMemo(() => {
    if (isSuper || hasUniversalExcel) return true;
    if (moduleType === 'incoming_letters') {
      return hasClientPermission(user, PERMISSIONS.INCOMING_LETTER_EXPORT_EXCEL);
    }
    if (moduleType === 'outgoing_letters') {
      return hasClientPermission(user, PERMISSIONS.OUTGOING_LETTER_EXPORT_EXCEL);
    }
    if (moduleType === 'borang') {
      return hasClientPermission(user, PERMISSIONS.BORANG_EXPORT_EXCEL);
    }
    return hasClientPermission(user, PERMISSIONS.DOCUMENT_EXPORT_EXCEL);
  }, [user, isSuper, hasUniversalExcel, moduleType]);

  const canZipSelected = moduleType === 'borang' ? canZipBorang : canZipGlobal;

  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('xlsx');
  const format: ExportFormat =
    selectedFormat === 'zip' && canZipSelected
      ? 'zip'
      : selectedFormat === 'xlsx' && canExcelSelected
        ? 'xlsx'
        : canExcelSelected
          ? 'xlsx'
          : 'zip';

  // Dynamic filters synced per selected module
  const [q, setQ] = useState('');
  const [unitId, setUnitId] = useState('');
  const [status, setStatus] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [documentCategoryId, setDocumentCategoryId] = useState('');
  const [visibility, setVisibility] = useState<VisibilityLevel | ''>('');
  const [priority, setPriority] = useState<LetterPriority | ''>('');
  const [isBorang, setIsBorang] = useState<'' | 'true' | 'false'>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [accreditationInstrument, setAccreditationInstrument] = useState<
    AccreditationInstrument | ''
  >('');
  const [accreditationCriterionId, setAccreditationCriterionId] = useState('');
  const [sourceType, setSourceType] = useState<BorangSourceType | ''>('');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<
    { mode: 'single'; uuid: string; fileName: string } | { mode: 'purge' } | null
  >(null);

  const unitsQuery = useUnitsQuery();
  const categoriesQuery = useDocumentCategoriesQuery();
  const yearsQuery = useAcademicYearsQuery();
  const criteriaQuery = useAccreditationCriteriaQuery(accreditationInstrument || undefined);
  const exportsQuery = useBulkExportsQuery();
  const createMutation = useCreateBulkExportMutation();
  const deleteMutation = useDeleteBulkExportMutation();
  const purgeExpiredMutation = usePurgeExpiredBulkExportsMutation();

  // Table filters & pagination for export history (matches Documents table pattern)
  const [historySearch, setHistorySearch] = useState('');
  const [historyModule, setHistoryModule] = useState('');
  const [historyFormat, setHistoryFormat] = useState<'' | 'xlsx' | 'zip'>('');
  const [historyStatus, setHistoryStatus] = useState<'' | 'active' | 'expired'>('');
  const [historyPage, setHistoryPage] = useState(1);
  const historyLimit = 10;

  const allExports = useMemo(() => exportsQuery.data ?? [], [exportsQuery.data]);
  const expiredCount = useMemo(
    () => allExports.filter((item) => item.isExpired).length,
    [allExports],
  );

  const filteredExports = useMemo(() => {
    const term = historySearch.trim().toLowerCase();
    return allExports.filter((item) => {
      if (historyModule && item.moduleType !== historyModule) return false;
      const isXlsx = item.zipFileName.toLowerCase().endsWith('.xlsx');
      if (historyFormat === 'xlsx' && !isXlsx) return false;
      if (historyFormat === 'zip' && isXlsx) return false;
      if (historyStatus === 'active' && item.isExpired) return false;
      if (historyStatus === 'expired' && !item.isExpired) return false;
      if (
        term &&
        !item.zipFileName.toLowerCase().includes(term) &&
        !item.userName.toLowerCase().includes(term) &&
        !item.moduleType.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [allExports, historySearch, historyModule, historyFormat, historyStatus]);

  const paginatedExports = useMemo(() => {
    const start = (historyPage - 1) * historyLimit;
    return filteredExports.slice(start, start + historyLimit);
  }, [filteredExports, historyPage]);

  const modalFilterCount =
    (historyModule ? 1 : 0) + (historyFormat ? 1 : 0) + (historyStatus ? 1 : 0);

  const resetHistoryFilters = () => {
    setHistorySearch('');
    setHistoryModule('');
    setHistoryFormat('');
    setHistoryStatus('');
    setHistoryPage(1);
  };

  const resetModuleFilters = () => {
    setQ('');
    setUnitId('');
    setStatus('');
    setAcademicYearId('');
    setDocumentCategoryId('');
    setVisibility('');
    setPriority('');
    setIsBorang('');
    setDateFrom('');
    setDateTo('');
    setAccreditationInstrument('');
    setAccreditationCriterionId('');
    setSourceType('');
  };

  const handleModuleChange = (nextModule: ExportModuleType) => {
    setSelectedModule(nextModule);
    resetModuleFilters();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const created = await createMutation.mutateAsync({
        moduleType,
        format,
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(unitId ? { unitId: Number(unitId) } : {}),
        ...(status ? { status } : {}),
        ...(academicYearId ? { academicYearId: Number(academicYearId) } : {}),
        ...(moduleType === 'documents' && documentCategoryId
          ? { documentCategoryId: Number(documentCategoryId) }
          : {}),
        ...(moduleType === 'documents' && visibility ? { visibility } : {}),
        ...(moduleType === 'incoming_letters' && priority ? { priority } : {}),
        ...(moduleType !== 'borang' && isBorang ? { isBorang: isBorang === 'true' } : {}),
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
        ...(moduleType === 'borang' && accreditationInstrument ? { accreditationInstrument } : {}),
        ...(moduleType === 'borang' && accreditationCriterionId
          ? { accreditationCriterionId: Number(accreditationCriterionId) }
          : {}),
        ...(moduleType === 'borang' && sourceType ? { sourceType } : {}),
      });
      setHistoryPage(1);
      setFeedback({
        type: 'success',
        text: `Ekspor dijadwalkan di background: ${created.zipFileName}. Daftar akan otomatis diperbarui saat selesai.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses ekspor.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setFeedback(null);
    try {
      if (deleteTarget.mode === 'single') {
        await deleteMutation.mutateAsync(deleteTarget.uuid);
        setFeedback({
          type: 'success',
          text: `Data dan berkas ekspor '${deleteTarget.fileName}' berhasil dihapus permanen.`,
        });
      } else {
        const res = await purgeExpiredMutation.mutateAsync();
        setFeedback({
          type: 'success',
          text: `Berhasil membersihkan ${res.deletedRows} entri ekspor kadaluarsa (${res.deletedFiles} berkas fisik).`,
        });
      }
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus ekspor.',
      });
    }
  };

  const columns: ColumnDef<DmsTableFeatures, BulkExportItem, unknown>[] = [
    {
      id: 'file',
      header: 'Berkas Ekspor',
      cell: ({ row }) => {
        const item = row.original;
        const isXlsx = item.zipFileName.toLowerCase().endsWith('.xlsx');
        return (
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              {isXlsx ? (
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-success-fg" />
              ) : (
                <FolderArchive className="h-4 w-4 shrink-0 text-warning-fg" />
              )}
              <span
                className="max-w-[340px] truncate font-medium text-foreground"
                title={item.zipFileName}
              >
                {item.zipFileName}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              Dibuat oleh {item.userName} • {new Date(item.createdAt).toLocaleString('id-ID')}
            </div>
          </div>
        );
      },
    },
    {
      id: 'module',
      header: 'Modul Sumber',
      cell: ({ row }) => (
        <span className="inline-flex items-center rounded border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium text-foreground">
          {MODULE_LABELS[row.original.moduleType] ?? row.original.moduleType}
        </span>
      ),
    },
    {
      id: 'size',
      header: 'Entri & Ukuran',
      cell: ({ row }) => (
        <div className="text-xs">
          <div className="font-semibold text-foreground">{row.original.totalFiles} entri</div>
          <div className="text-[11px] text-muted-foreground">
            {formatBytes(row.original.fileSizeBytes)}
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Masa Berlaku (TTL 24 Jam)',
      cell: ({ row }) => {
        const item = row.original;
        if (item.status === 'processing') {
          return <StatusBadge tone="info" label="Memproses..." />;
        }
        if (item.status === 'failed') {
          return <StatusBadge tone="danger" label="Gagal" />;
        }
        return item.isExpired ? (
          <StatusBadge tone="danger" label="Kadaluarsa" />
        ) : (
          <div className="space-y-0.5">
            <StatusBadge tone="success" label="Aktif" />
            <div className="text-[11px] text-muted-foreground">
              s.d. {new Date(item.expiresAt).toLocaleString('id-ID')}
            </div>
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: () => <div className="text-right">Aksi</div>,
      cell: ({ row }) => {
        const item = row.original;
        const prefix =
          item.status === 'processing' ? (
            <span className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-1 text-xs text-muted-foreground">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Antrean
            </span>
          ) : item.status === 'failed' ? (
            <span className="text-xs text-destructive">Gagal</span>
          ) : item.isExpired ? (
            <span className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-1 text-xs text-muted-foreground">
              <Lock className="h-3 w-3" />
              Terkunci
            </span>
          ) : null;

        return (
          <div className="flex justify-end">
            <TableRowActions
              prefix={prefix}
              actions={[
                {
                  key: 'download',
                  label: 'Unduh',
                  icon: Download,
                  showLabel: true,
                  href: getBulkExportDownloadUrl(item.uuid),
                  hidden: item.status !== 'completed' || item.isExpired,
                },
                {
                  key: 'delete',
                  label: 'Hapus permanen data & berkas (Super Admin)',
                  icon: Trash2,
                  tone: 'danger',
                  hidden: !isSuper,
                  disabled: deleteMutation.isPending,
                  onClick: () =>
                    setDeleteTarget({
                      mode: 'single',
                      uuid: item.uuid,
                      fileName: item.zipFileName,
                    }),
                },
              ]}
            />
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ekspor Pintar & Arsip Massal"
        description="Ekspor tabel Excel (.xlsx) terproteksi anti Formula Injection atau bundel arsip fisik (.zip). Tautan aktif selama 24 jam, lalu otomatis terkunci hingga dihapus oleh Super Admin."
        actions={
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={exportsQuery.isFetching}
            onClick={() => void exportsQuery.refetch()}
          >
            <RefreshCw className={`h-4 w-4 ${exportsQuery.isFetching ? 'animate-spin' : ''}`} />
            Segarkan Riwayat
          </Button>
        }
      />

      {feedback ? (
        <AutoAlert
          type={feedback.type}
          message={feedback.text}
          durationMs={4000}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      {/* Section 1 (Full Width): Buat Paket Ekspor Baru */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-primary" />
            Buat Paket Ekspor Baru
          </CardTitle>
          <CardDescription>
            Pilih modul sumber, format keluaran, dan saring data dengan filter yang disesuaikan
            otomatis mengikuti tabel modul terpilih.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-1.5 lg:col-span-6">
                <Label htmlFor="export-module">Modul Sumber</Label>
                <Select
                  id="export-module"
                  value={moduleType}
                  onChange={(e) => handleModuleChange(e.target.value as ExportModuleType)}
                >
                  {(availableModules.length > 0 ? availableModules : MODULE_OPTIONS).map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  {MODULE_OPTIONS.find((m) => m.value === moduleType)?.desc}
                </p>
              </div>

              <div className="space-y-1.5 lg:col-span-6">
                <Label>Format Keluaran</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canExcelSelected}
                    onClick={() => setSelectedFormat('xlsx')}
                    className={`flex items-center gap-2 rounded-md border p-2.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      format === 'xlsx'
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:bg-accent'
                    }`}
                  >
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-success-fg" />
                    <div>
                      <div className="font-semibold text-foreground">Excel (.xlsx)</div>
                      <div>Sanitized Spreadsheet</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!canZipSelected}
                    onClick={() => setSelectedFormat('zip')}
                    className={`flex items-center gap-2 rounded-md border p-2.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      format === 'zip'
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:bg-accent'
                    }`}
                  >
                    <FolderArchive className="h-4 w-4 shrink-0 text-warning-fg" />
                    <div>
                      <div className="font-semibold text-foreground">Bundel (.zip)</div>
                      <div>Indeks Excel + Berkas</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Filter Dinamis sesuai Modul Sumber */}
            <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Filter Data ({MODULE_OPTIONS.find((m) => m.value === moduleType)?.label})
                </span>
                <button
                  type="button"
                  onClick={resetModuleFilters}
                  className="text-xs text-primary hover:underline"
                >
                  Reset Filter
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="export-q" className="text-xs">
                    Kata Kunci (Judul / Nomor / Perihal)
                  </Label>
                  <Input
                    id="export-q"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Kosongkan untuk mengekspor semua data..."
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="export-unit" className="text-xs">
                    Unit Kerja
                  </Label>
                  <Select
                    id="export-unit"
                    value={unitId}
                    onChange={(e) => setUnitId(e.target.value)}
                  >
                    <option value="">Semua Unit</option>
                    {(unitsQuery.data ?? []).map((u) => (
                      <option key={u.id} value={String(u.id)}>
                        [{u.code}] {u.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="export-year" className="text-xs">
                    Tahun Akademik
                  </Label>
                  <Select
                    id="export-year"
                    value={academicYearId}
                    onChange={(e) => setAcademicYearId(e.target.value)}
                  >
                    <option value="">Semua Tahun Akademik</option>
                    {(yearsQuery.data ?? []).map((y) => (
                      <option key={y.id} value={String(y.id)}>
                        {y.name} {y.isActive ? '(Aktif)' : ''}
                      </option>
                    ))}
                  </Select>
                </div>

                {moduleType === 'documents' ? (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="export-doc-cat" className="text-xs">
                        Kategori Dokumen
                      </Label>
                      <Select
                        id="export-doc-cat"
                        value={documentCategoryId}
                        onChange={(e) => setDocumentCategoryId(e.target.value)}
                      >
                        <option value="">Semua Kategori</option>
                        {(categoriesQuery.data ?? []).map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-doc-status" className="text-xs">
                        Status Dokumen
                      </Label>
                      <Select
                        id="export-doc-status"
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                      >
                        <option value="">Semua Status</option>
                        {DOCUMENT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {DOC_STATUS_LABELS[s] ?? s}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-doc-vis" className="text-xs">
                        Visibilitas
                      </Label>
                      <Select
                        id="export-doc-vis"
                        value={visibility}
                        onChange={(e) => setVisibility(e.target.value as VisibilityLevel | '')}
                      >
                        <option value="">Semua Visibilitas</option>
                        {VISIBILITY_LEVELS.map((v) => (
                          <option key={v} value={v}>
                            {VISIBILITY_LABELS[v] ?? v}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-doc-borang" className="text-xs">
                        Bukti Borang Akreditasi
                      </Label>
                      <Select
                        id="export-doc-borang"
                        value={isBorang}
                        onChange={(e) => setIsBorang(e.target.value as '' | 'true' | 'false')}
                      >
                        <option value="">Semua Dokumen</option>
                        <option value="true">Hanya Bukti Borang</option>
                        <option value="false">Bukan Bukti Borang</option>
                      </Select>
                    </div>
                  </>
                ) : null}

                {moduleType === 'incoming_letters' ? (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="export-in-status" className="text-xs">
                        Status Surat Masuk
                      </Label>
                      <Select
                        id="export-in-status"
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                      >
                        <option value="">Semua Status</option>
                        {INCOMING_LETTER_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {INCOMING_STATUS_LABELS[s] ?? s}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-in-prio" className="text-xs">
                        Prioritas Surat
                      </Label>
                      <Select
                        id="export-in-prio"
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as LetterPriority | '')}
                      >
                        <option value="">Semua Prioritas</option>
                        {LETTER_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {PRIORITY_LABELS[p] ?? p}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-in-borang" className="text-xs">
                        Bukti Borang Akreditasi
                      </Label>
                      <Select
                        id="export-in-borang"
                        value={isBorang}
                        onChange={(e) => setIsBorang(e.target.value as '' | 'true' | 'false')}
                      >
                        <option value="">Semua Surat Masuk</option>
                        <option value="true">Hanya Bukti Borang</option>
                        <option value="false">Bukan Bukti Borang</option>
                      </Select>
                    </div>
                  </>
                ) : null}

                {moduleType === 'outgoing_letters' ? (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="export-out-status" className="text-xs">
                        Status Surat Keluar
                      </Label>
                      <Select
                        id="export-out-status"
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                      >
                        <option value="">Semua Status</option>
                        {OUTGOING_LETTER_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {OUTGOING_STATUS_LABELS[s] ?? s}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-out-borang" className="text-xs">
                        Bukti Borang Akreditasi
                      </Label>
                      <Select
                        id="export-out-borang"
                        value={isBorang}
                        onChange={(e) => setIsBorang(e.target.value as '' | 'true' | 'false')}
                      >
                        <option value="">Semua Surat Keluar</option>
                        <option value="true">Hanya Bukti Borang</option>
                        <option value="false">Bukan Bukti Borang</option>
                      </Select>
                    </div>
                  </>
                ) : null}

                {moduleType === 'borang' ? (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="export-borang-inst" className="text-xs">
                        Instrumen Akreditasi
                      </Label>
                      <Select
                        id="export-borang-inst"
                        value={accreditationInstrument}
                        onChange={(e) => {
                          setAccreditationInstrument(
                            e.target.value as AccreditationInstrument | '',
                          );
                          setAccreditationCriterionId('');
                        }}
                      >
                        <option value="">Semua Instrumen</option>
                        {ACCREDITATION_INSTRUMENTS.map((inst) => (
                          <option key={inst} value={inst}>
                            {inst}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-borang-crit" className="text-xs">
                        Kriteria / Standar
                      </Label>
                      <Select
                        id="export-borang-crit"
                        value={accreditationCriterionId}
                        onChange={(e) => setAccreditationCriterionId(e.target.value)}
                      >
                        <option value="">Semua Kriteria</option>
                        {(criteriaQuery.data ?? []).map((cr) => (
                          <option key={cr.id} value={String(cr.id)}>
                            {cr.code} — {cr.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="export-borang-src" className="text-xs">
                        Sumber Bukti
                      </Label>
                      <Select
                        id="export-borang-src"
                        value={sourceType}
                        onChange={(e) => setSourceType(e.target.value as BorangSourceType | '')}
                      >
                        <option value="">Semua Sumber</option>
                        <option value="document">E-Arsip Dokumen</option>
                        <option value="incoming_letter">Surat Masuk</option>
                        <option value="outgoing_letter">Surat Keluar</option>
                      </Select>
                    </div>
                  </>
                ) : null}

                <div className="space-y-1">
                  <Label htmlFor="export-date-from" className="text-xs">
                    Dari Tanggal
                  </Label>
                  <Input
                    id="export-date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="export-date-to" className="text-xs">
                    Sampai Tanggal
                  </Label>
                  <Input
                    id="export-date-to"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <ShieldCheck className="h-4 w-4 shrink-0 text-success-fg" />
                <span>
                  Setiap sel teks otomatis dibersihkan dengan <code>SpreadsheetSanitizer</code>{' '}
                  untuk mencegah CSV/Excel Formula Injection (<code>= + - @</code>).
                </span>
              </div>
              <Button type="submit" disabled={createMutation.isPending}>
                <Archive className="h-4 w-4" />
                <span>
                  {createMutation.isPending ? 'Memproses Ekspor...' : 'Bangun Paket Ekspor'}
                </span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Section 2 (Full Width): Pusat Unduhan Ekspor — Gaya Tabel & Filter Dokumen */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Pusat Unduhan Ekspor (TTL 24 Jam)
            </h2>
            <p className="text-xs text-muted-foreground">
              Setelah 24 jam akses unduhan otomatis terkunci. Penghapusan permanen data &amp; berkas
              hanya dilakukan oleh Super Admin.
            </p>
          </div>
          {isSuper && expiredCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
              disabled={purgeExpiredMutation.isPending}
              onClick={() => setDeleteTarget({ mode: 'purge' })}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bersihkan Kadaluarsa ({expiredCount})
            </Button>
          ) : null}
        </div>

        <TableFilterBar
          searchValue={historySearch}
          onSearchChange={(val) => {
            setHistorySearch(val);
            setHistoryPage(1);
          }}
          searchPlaceholder="Cari nama berkas, pembuat, atau modul ekspor..."
          activeFilterCount={(historySearch.trim() ? 1 : 0) + modalFilterCount}
          onReset={resetHistoryFilters}
          resultSummary={`${filteredExports.length} dari ${allExports.length} paket ekspor`}
          filterModalTitle="Filter Riwayat Pusat Unduhan Ekspor"
          filterModalDescription="Saring daftar paket ekspor berdasarkan modul sumber, format berkas, atau status masa berlaku (TTL 24 Jam)."
          filterModalCount={modalFilterCount}
          filterModalWidthClassName="max-w-2xl"
          filterModalContent={
            <div className="grid gap-3.5 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Modul Sumber</Label>
                <Select
                  aria-label="Filter modul riwayat ekspor"
                  value={historyModule}
                  onChange={(e) => {
                    setHistoryModule(e.target.value);
                    setHistoryPage(1);
                  }}
                >
                  <option value="">Semua Modul</option>
                  {MODULE_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Format Berkas</Label>
                <Select
                  aria-label="Filter format riwayat ekspor"
                  value={historyFormat}
                  onChange={(e) => {
                    setHistoryFormat(e.target.value as '' | 'xlsx' | 'zip');
                    setHistoryPage(1);
                  }}
                >
                  <option value="">Semua Format</option>
                  <option value="xlsx">Excel (.xlsx)</option>
                  <option value="zip">Bundel (.zip)</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Status TTL</Label>
                <Select
                  aria-label="Filter masa berlaku ekspor"
                  value={historyStatus}
                  onChange={(e) => {
                    setHistoryStatus(e.target.value as '' | 'active' | 'expired');
                    setHistoryPage(1);
                  }}
                >
                  <option value="">Semua Status</option>
                  <option value="active">Aktif</option>
                  <option value="expired">Kadaluarsa (Terkunci)</option>
                </Select>
              </div>
            </div>
          }
        />

        {exportsQuery.isError ? (
          <AutoAlert type="error" message={exportsQuery.error.message} />
        ) : null}

        {allExports.some((item) => item.status === 'processing') ? (
          <JobProgressCard
            title="Sedang Memproses Paket Ekspor di Background Queue"
            stage="Mengumpulkan data, menyusun Excel/ZIP, dan menyimpan ke storage..."
            progress={65}
          />
        ) : null}

        <ServerDataTable
          caption="Daftar Riwayat Pusat Unduhan Ekspor"
          columns={columns}
          data={paginatedExports}
          page={historyPage}
          limit={historyLimit}
          total={filteredExports.length}
          isLoading={exportsQuery.isPending}
          emptyMessage={
            allExports.length === 0
              ? 'Belum ada riwayat paket ekspor.'
              : 'Tidak ada paket ekspor yang sesuai filter.'
          }
          onPageChange={setHistoryPage}
        />
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.mode === 'purge'
            ? 'Bersihkan Seluruh Ekspor Kadaluarsa'
            : 'Hapus Data & Berkas Ekspor'
        }
        description={
          deleteTarget?.mode === 'purge'
            ? `Apakah Anda yakin ingin menghapus permanen seluruh ${expiredCount} riwayat ekspor yang kadaluarsa beserta berkas fisiknya dari server?`
            : `Apakah Anda yakin ingin menghapus permanen data dan berkas '${deleteTarget?.fileName ?? ''}'? Tindakan ini tidak dapat dibatalkan.`
        }
        confirmLabel="Ya, Hapus Permanen"
        cancelLabel="Batal"
        destructive
        isLoading={deleteMutation.isPending || purgeExpiredMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
