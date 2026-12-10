import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  DOCUMENT_STATUSES,
  getAllowedDomainsForRoles,
  PERMISSIONS,
  REMINDER_INTERVALS,
  toRomanMonth,
  VISIBILITY_LEVELS,
  type DocumentStatus,
  type VisibilityLevel,
} from '@dms/shared';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Building2,
  Check,
  Clock,
  Copy,
  Eye,
  FilePlus2,
  FileText,
  Globe,
  GraduationCap,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs, type SegmentedTabItem } from '@/components/shared/segmented-tabs';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { StatusBadge, type StatusTone } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  useAcademicYearsQuery,
  useAccreditationCriteriaQuery,
  useDocumentCategoriesQuery,
  useUnitsQuery,
} from '@/features/master/api';
import {
  useCreateDocumentMutation,
  useDeleteDocumentMutation,
  useDocumentsListQuery,
  useForceDeleteDocumentMutation,
  useRestoreDocumentMutation,
} from '../api';

const DEFAULT_WORD_NUMBER_FORMAT = '{seq}/UNIVBI.{unit}/{cat}/{roman_month}/{year}';

const OPTIONAL_WORD_PLACEHOLDERS = [
  { code: '{TANGGAL_SAH}', label: 'Tanggal Pengesahan' },
  { code: '{PEJABAT}', label: 'Nama Pejabat Pengesah' },
  { code: '{UUID}', label: 'Kode Verifikasi' },
  { code: '{VERIFY_URL}', label: 'Tautan Verifikasi QR' },
] as const;

function buildWordNumberPreview(
  template: string | null | undefined,
  unitCode: string,
  categoryCode: string,
  issuedDate: string,
): string {
  const parsed = issuedDate ? new Date(`${issuedDate}T00:00:00`) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = String(safeDate.getFullYear());
  const monthNum = safeDate.getMonth() + 1;
  const month = String(monthNum).padStart(2, '0');
  const romanMonth = toRomanMonth(monthNum);

  return (template || DEFAULT_WORD_NUMBER_FORMAT)
    .replace(/\{seq(?::(\d+))?\}/g, (_match, padRaw?: string) => {
      const padWidth = padRaw ? Math.max(1, Math.min(10, Number(padRaw))) : 3;
      return 'X'.repeat(padWidth);
    })
    .replace(/\{unit\}/g, unitCode)
    .replace(/\{cat\}/g, categoryCode)
    .replace(/\{roman_month\}/g, romanMonth)
    .replace(/\{month\}/g, month)
    .replace(/\{year\}/g, year);
}

type DocumentTab = 'all' | 'public' | 'internal' | 'confidential' | 'pending_me' | 'trash';

interface DocRow extends Record<string, unknown> {
  id: number;
  uuid: string;
  title: string;
  documentNumber: string | null;
  visibility: string;
  status: string;
  currentStep: number;
  totalSteps: number;
  unitCode: string;
  unitName: string;
  categoryName: string;
  categoryDomain: string;
  uploaderName: string;
  issuedDate: string;
  hasExpiry: boolean;
  expiredDate: string | null;
  isBorang: boolean;
  requiresWetSignature: boolean;
}

function formatShortDateId(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

const STATUS_TONE: Record<string, StatusTone> = {
  draft: 'neutral',
  pending: 'info',
  revision: 'warning',
  waiting_signature: 'warning',
  approved: 'success',
  rejected: 'danger',
  expired: 'danger',
  archived: 'neutral',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draf',
  pending: 'Menunggu Approval',
  revision: 'Perlu Revisi',
  waiting_signature: 'Menunggu TTD Basah',
  approved: 'Disahkan',
  rejected: 'Ditolak',
  expired: 'Kedaluwarsa',
  archived: 'Arsip Pasif',
};

export interface DocumentsInitialSearch {
  tab?: DocumentTab;
  status?: string;
}

export function DocumentsListPage({ initialSearch }: { initialSearch?: DocumentsInitialSearch }) {
  const navigate = useNavigate();
  const meQuery = useCurrentUserQuery();
  const unitsQuery = useUnitsQuery();
  const categoriesQuery = useDocumentCategoriesQuery();
  const academicYearsQuery = useAcademicYearsQuery();

  const [tab, setTab] = useState<DocumentTab>(initialSearch?.tab ?? 'all');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | ''>(
    initialSearch?.status && DOCUMENT_STATUSES.includes(initialSearch.status as DocumentStatus)
      ? (initialSearch.status as DocumentStatus)
      : '',
  );
  const [unitFilter, setUnitFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [academicYearFilter, setAcademicYearFilter] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityLevel | ''>('');
  const [isBorangFilter, setIsBorangFilter] = useState<'' | 'true' | 'false'>('');
  const [hasExpiryFilter, setHasExpiryFilter] = useState<'' | 'true' | 'false'>('');
  const [hasFileFilter, setHasFileFilter] = useState<'' | 'true' | 'false'>('');
  const [issuedFromFilter, setIssuedFromFilter] = useState('');
  const [issuedToFilter, setIssuedToFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocRow | null>(null);

  // Create form state (Wizard 3 langkah + Tata Kelola Penomoran + Rantai Dokumen)
  type CreateStep = 'klasifikasi' | 'berkas' | 'borang';
  const [createStep, setCreateStep] = useState<CreateStep>('klasifikasi');
  const [title, setTitle] = useState('');
  const [unitId, setUnitId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [visibility, setVisibility] = useState<VisibilityLevel>('internal');
  const [description, setDescription] = useState('');
  const [issuedDate, setIssuedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expiredDate, setExpiredDate] = useState('');
  const [reminderIntervals, setReminderIntervals] = useState<string[]>(['h60', 'h30', 'h7']);
  const [isManualNumber, setIsManualNumber] = useState(false);
  const [manualNumber, setManualNumber] = useState('');
  const [requiresWetSignature, setRequiresWetSignature] = useState(false);
  const [replacesDocumentId, setReplacesDocumentId] = useState('');
  const [isBorang, setIsBorang] = useState(false);
  const [selectedCriterionIds, setSelectedCriterionIds] = useState<number[]>([]);
  const [submitNow, setSubmitNow] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [createAnother, setCreateAnother] = useState(false);

  const docsQuery = useDocumentsListQuery({
    page,
    q: search.trim() || undefined,
    visibility:
      tab === 'public' || tab === 'internal' || tab === 'confidential'
        ? tab
        : visibilityFilter || undefined,
    status: statusFilter || undefined,
    unitId: unitFilter ? Number(unitFilter) : undefined,
    documentCategoryId: categoryFilter ? Number(categoryFilter) : undefined,
    academicYearId: academicYearFilter ? Number(academicYearFilter) : undefined,
    isBorang: isBorangFilter === '' ? undefined : isBorangFilter === 'true',
    hasExpiry: hasExpiryFilter === '' ? undefined : hasExpiryFilter === 'true',
    hasFile: hasFileFilter === '' ? undefined : hasFileFilter === 'true',
    issuedFrom: issuedFromFilter || undefined,
    issuedTo: issuedToFilter || undefined,
    trashed: tab === 'trash',
    pendingMyApproval: tab === 'pending_me',
  });

  // Daftar kandidat dokumen lama untuk Rantai Dokumen (Gantikan Dokumen Lama)
  const replaceableDocsQuery = useDocumentsListQuery({
    page: 1,
    limit: 100,
  });

  const createMutation = useCreateDocumentMutation();
  const deleteMutation = useDeleteDocumentMutation();
  const restoreMutation = useRestoreDocumentMutation();
  const forceDeleteMutation = useForceDeleteDocumentMutation();

  const me = meQuery.data;
  const isSuperAdmin = Boolean(me?.roles.includes('super_admin'));
  const hasGlobalScope =
    isSuperAdmin || Boolean(me?.permissions.includes(PERMISSIONS.DOCUMENT_SCOPE_GLOBAL));
  const canViewConfidential =
    isSuperAdmin ||
    Boolean(me?.permissions.includes(PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_ALL)) ||
    Boolean(me?.permissions.includes(PERMISSIONS.DOCUMENT_VIEW_CONFIDENTIAL_DOMAIN));

  // Filter daftar Unit sesuai cakupan garis komando user
  const accessibleUnits = (() => {
    const all = unitsQuery.data ?? [];
    if (hasGlobalScope) return all;
    const myUnit = me?.unit;
    if (!myUnit) return [];
    const myPath = myUnit.materializedPath;
    return all.filter(
      (u) => u.id === myUnit.id || (myPath && u.materializedPath.startsWith(`${myPath}.`)),
    );
  })();

  // Filter daftar Kategori sesuai domain kewenangan role & cakupan unit user
  const accessibleCategories = (() => {
    const all = categoriesQuery.data ?? [];
    if (hasGlobalScope) return all;
    const allowedDomains = getAllowedDomainsForRoles(me?.roles ?? []);
    const accessibleUnitIdSet = new Set(accessibleUnits.map((u) => u.id));
    return all.filter((c) => {
      if (
        allowedDomains !== null &&
        c.domain !== 'general' &&
        !allowedDomains.includes(c.domain as never)
      ) {
        return false;
      }
      const allowedUnitIds = (c as { allowedUnitIds?: number[] }).allowedUnitIds;
      if (allowedUnitIds && allowedUnitIds.length > 0) {
        return allowedUnitIds.some((uid) => accessibleUnitIdSet.has(uid));
      }
      return true;
    });
  })();

  // Filter daftar Visibilitas sesuai izin confidential
  const accessibleVisibilities = canViewConfidential
    ? VISIBILITY_LEVELS
    : VISIBILITY_LEVELS.filter((v) => v !== 'confidential');

  const [copiedWordCode, setCopiedWordCode] = useState<string | null>(null);

  const selectedCategory = (categoriesQuery.data ?? []).find((c) => String(c.id) === categoryId);
  const effectiveUnitId = unitId || String(meQuery.data?.unit?.id ?? '');
  const selectedUnit = (unitsQuery.data ?? []).find((u) => String(u.id) === effectiveUnitId);
  const wordNumberPreview =
    selectedUnit && selectedCategory
      ? buildWordNumberPreview(
          selectedCategory.numberFormat,
          selectedUnit.code,
          selectedCategory.code,
          issuedDate,
        )
      : null;

  const handleCopyWordCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedWordCode(code);
      window.setTimeout(() => {
        setCopiedWordCode((current) => (current === code ? null : current));
      }, 2000);
    } catch {
      // Abaikan jika clipboard diblokir browser
    }
  };
  const unitInstrument = selectedUnit?.accreditationInstrument ?? undefined;
  const criteriaQuery = useAccreditationCriteriaQuery(unitInstrument);
  const activeAcademicYear = (academicYearsQuery.data ?? []).find((y) => y.isActive);
  const effectiveAcademicYearId =
    academicYearId || (activeAcademicYear ? String(activeAcademicYear.id) : '');

  const resetCreateForm = () => {
    setCreateStep('klasifikasi');
    setTitle('');
    setCategoryId('');
    setDescription('');
    setExpiredDate('');
    setReminderIntervals(['h60', 'h30', 'h7']);
    setIsManualNumber(false);
    setManualNumber('');
    setRequiresWetSignature(false);
    setReplacesDocumentId('');
    setIsBorang(false);
    setSelectedCriterionIds([]);
    setSubmitNow(true);
    setSelectedFile(null);
    setFormError(null);
  };

  const toggleCriterion = (id: number) => {
    setSelectedCriterionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleReminderInterval = (interval: string) => {
    setReminderIntervals((prev) =>
      prev.includes(interval) ? prev.filter((item) => item !== interval) : [...prev, interval],
    );
  };

  const items: DocRow[] = (docsQuery.data?.data ?? []).map((d) => ({
    id: d.id,
    uuid: d.uuid,
    title: d.title,
    documentNumber: d.documentNumber,
    visibility: d.visibility,
    status: d.status,
    currentStep: d.currentStep,
    totalSteps: d.totalSteps,
    unitCode: d.unitCode,
    unitName: d.unitName,
    categoryName: d.categoryName,
    categoryDomain: d.categoryDomain,
    uploaderName: d.uploaderName,
    issuedDate: d.issuedDate,
    hasExpiry: d.hasExpiry,
    expiredDate: d.expiredDate,
    isBorang: d.isBorang,
    requiresWetSignature: d.requiresWetSignature,
  }));
  const meta = docsQuery.data?.meta;

  const handleCreate = async (e: FormEvent, stayOpen = false) => {
    e.preventDefault();
    setFormError(null);
    setFormFeedback(null);

    const chosenUnitId = unitId || String(meQuery.data?.unit?.id ?? '');
    if (!title.trim() || title.trim().length < 3) {
      setCreateStep('klasifikasi');
      setFormError('Judul dokumen minimal 3 karakter.');
      return;
    }
    if (!chosenUnitId || !categoryId) {
      setCreateStep('klasifikasi');
      setFormError('Unit kerja dan kategori dokumen wajib dipilih.');
      return;
    }

    const fd = new FormData();
    fd.append('title', title.trim());
    fd.append('unitId', chosenUnitId);
    fd.append('documentCategoryId', categoryId);
    if (effectiveAcademicYearId) fd.append('academicYearId', effectiveAcademicYearId);
    fd.append('visibility', visibility);
    if (description.trim()) fd.append('description', description.trim());
    fd.append('issuedDate', issuedDate);
    if (selectedCategory?.hasExpiry && expiredDate) {
      fd.append('expiredDate', expiredDate);
      fd.append('reminderIntervals', JSON.stringify(reminderIntervals));
    }
    fd.append('isManualNumber', String(isManualNumber));
    if (isManualNumber && manualNumber.trim()) {
      fd.append('manualDocumentNumber', manualNumber.trim());
    }
    fd.append('requiresWetSignature', String(isManualNumber ? false : requiresWetSignature));
    if (replacesDocumentId) fd.append('replacesDocumentId', replacesDocumentId);
    fd.append('isBorang', String(isBorang));
    if (isBorang && selectedCriterionIds.length > 0) {
      fd.append('criterionIds', JSON.stringify(selectedCriterionIds));
    }
    fd.append('submitNow', String(submitNow));
    if (selectedFile) fd.append('file', selectedFile);

    try {
      const res = await createMutation.mutateAsync(fd);
      resetCreateForm();
      if (stayOpen || createAnother) {
        setCreateAnother(false);
        setFormFeedback('Dokumen berhasil dibuat. Silakan lanjutkan membuat dokumen berikutnya.');
        return;
      }
      setShowCreate(false);
      await navigate({
        to: '/admin/documents/$id',
        params: { id: String(res.data.document.id) },
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat dokumen');
    }
  };

  const columns: ColumnDef<DmsTableFeatures, DocRow, unknown>[] = [
    {
      id: 'rowNumber',
      header: 'No.',
      cell: ({ row }) => (
        <span className="text-xs font-medium tabular-nums text-muted-foreground">
          {(page - 1) * (meta?.limit ?? 20) + row.index + 1}
        </span>
      ),
    },
    {
      accessorKey: 'documentNumber',
      header: 'Nomor Surat',
      cell: ({ row }) => (
        <div className="max-w-[220px] space-y-0.5">
          <div
            className="truncate font-mono text-xs font-semibold text-foreground"
            title={row.original.documentNumber ?? '(Belum Bernomor)'}
          >
            {row.original.documentNumber ?? '(Belum Bernomor)'}
          </div>
          <div
            className="truncate text-[11px] text-muted-foreground"
            title={row.original.categoryName}
          >
            {row.original.categoryName}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'title',
      header: 'Judul Naskah Dinas',
      cell: ({ row }) => (
        <div className="max-w-[260px] space-y-0.5">
          <Link
            to="/admin/documents/$id"
            params={{ id: String(row.original.id) }}
            className="block truncate text-xs font-semibold text-foreground hover:text-primary hover:underline"
            title={row.original.title}
          >
            {row.original.title}
          </Link>
          <div className="whitespace-nowrap text-[11px] text-muted-foreground">
            Terbit: {formatShortDateId(row.original.issuedDate)}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'unitName',
      header: 'Unit Kerja / Prodi',
      cell: ({ row }) => (
        <div
          className="max-w-[200px] truncate text-xs text-foreground"
          title={row.original.unitName}
        >
          {row.original.unitName}
        </div>
      ),
    },
    {
      accessorKey: 'visibility',
      header: 'Akses',
      cell: ({ row }) => (
        <StatusBadge
          label={
            row.original.visibility === 'public'
              ? 'Publik'
              : row.original.visibility === 'confidential'
                ? 'Rahasia'
                : 'Internal'
          }
          tone={
            row.original.visibility === 'confidential'
              ? 'danger'
              : row.original.visibility === 'public'
                ? 'success'
                : 'info'
          }
        />
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <div className="space-y-0.5">
          <StatusBadge
            label={
              row.original.status === 'waiting_signature'
                ? 'Menunggu TTD'
                : (STATUS_LABEL[row.original.status] ?? row.original.status)
            }
            tone={STATUS_TONE[row.original.status] ?? 'neutral'}
          />
          {row.original.status === 'pending' && row.original.totalSteps > 0 ? (
            <div className="whitespace-nowrap text-[10px] text-muted-foreground">
              Tahap {row.original.currentStep}/{row.original.totalSteps}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: 'hasExpiry',
      header: 'Masa Berlaku',
      cell: ({ row }) =>
        row.original.hasExpiry && row.original.expiredDate ? (
          <StatusBadge label={formatShortDateId(row.original.expiredDate)} tone="warning" />
        ) : (
          <StatusBadge label="Permanen" tone="info" />
        ),
    },
    {
      accessorKey: 'isBorang',
      header: 'Borang',
      cell: ({ row }) =>
        row.original.isBorang ? (
          <StatusBadge label="Borang" tone="success" />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      id: 'actions',
      header: () => <span className="block text-right">Aksi</span>,
      cell: ({ row }) => (
        <TableRowActions
          className="w-full"
          actions={
            tab === 'trash'
              ? [
                  {
                    key: 'restore',
                    label: 'Pulihkan',
                    icon: RotateCcw,
                    tone: 'success',
                    showLabel: true,
                    onClick: () => void restoreMutation.mutateAsync(row.original.id),
                  },
                  {
                    key: 'force-delete',
                    label: 'Hapus permanen',
                    icon: Trash2,
                    tone: 'danger',
                    onClick: () => setDeleteTarget(row.original),
                  },
                ]
              : [
                  {
                    key: 'detail',
                    label: `Lihat detail dokumen ${row.original.title}`,
                    icon: Eye,
                    tone: 'primary',
                    to: '/admin/documents/$id',
                    params: { id: String(row.original.id) },
                  },
                  {
                    key: 'delete',
                    label: `Hapus dokumen ${row.original.title}`,
                    icon: Trash2,
                    tone: 'danger',
                    onClick: () => setDeleteTarget(row.original),
                  },
                ]
          }
        />
      ),
    },
  ];

  const tabs: Array<{ id: DocumentTab; label: string }> = [
    { id: 'all', label: 'Semua Arsip' },
    { id: 'pending_me', label: 'Menunggu Approval Saya' },
    { id: 'public', label: 'Publik' },
    { id: 'internal', label: 'Internal' },
    ...(canViewConfidential
      ? [{ id: 'confidential' as const, label: 'Rahasia (Confidential)' }]
      : []),
    { id: 'trash', label: 'Tempat Sampah' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="E-Arsip & Tata Kelola Naskah Dinas"
        description="Pengajuan draf, approval berjenjang Warek I/II & Senat, alur TTD basah, dan isolasi ConfidentialGuard."
        actions={
          <Button size="sm" onClick={() => setShowCreate(true)}>
            <FilePlus2 />
            Ajukan Dokumen Baru
          </Button>
        }
      />

      <FormDialog
        open={showCreate}
        onOpenChange={(open) => {
          setShowCreate(open);
          if (!open) {
            setFormFeedback(null);
            setFormError(null);
          }
        }}
        title="Buat Dokumen Arsip"
        description="Lengkapi klasifikasi naskah, berkas PDF/Word, tata kelola penomoran, serta rantai pembaruan dokumen lama."
        widthClassName="max-w-6xl"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          {formFeedback ? (
            <AutoAlert
              type="success"
              message={formFeedback}
              onClose={() => setFormFeedback(null)}
            />
          ) : null}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Panel Kiri: Wizard 3 Langkah */}
            <div className="space-y-4 rounded-xl border border-border bg-card/60 p-4 lg:col-span-8">
              <SegmentedTabs<CreateStep>
                ariaLabel="Langkah pembuatan dokumen arsip"
                value={createStep}
                onChange={setCreateStep}
                className="w-full justify-between sm:w-auto"
                items={[
                  { id: 'klasifikasi', label: '1. Klasifikasi', icon: FileText },
                  { id: 'berkas', label: '2. Unggah Berkas', icon: UploadCloud },
                  { id: 'borang', label: '3. Borang & Berlaku', icon: GraduationCap },
                ]}
              />

              {createStep === 'klasifikasi' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="doc-title">Judul Dokumen *</Label>
                    <Input
                      id="doc-title"
                      placeholder="Contoh: SK Rektor tentang Penetapan Kalender Akademik 2026/2027"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="doc-unit">Unit Kerja / Prodi *</Label>
                    <Select
                      id="doc-unit"
                      value={effectiveUnitId}
                      onChange={(e) => {
                        setUnitId(e.target.value);
                        setSelectedCriterionIds([]);
                      }}
                      required
                    >
                      <option value="">Pilih Unit...</option>
                      {(unitsQuery.data ?? []).map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.code} — {u.name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="doc-cat">Kategori Dokumen *</Label>
                    <Select
                      id="doc-cat"
                      value={categoryId}
                      onChange={(e) => {
                        setCategoryId(e.target.value);
                        const found = (categoriesQuery.data ?? []).find(
                          (c) => String(c.id) === e.target.value,
                        );
                        if (found) {
                          setVisibility(found.defaultVisibility as VisibilityLevel);
                          if (!isManualNumber) {
                            setRequiresWetSignature(found.requiresWetSignature);
                          }
                          if (!found.hasExpiry) {
                            setExpiredDate('');
                          }
                        }
                      }}
                      required
                    >
                      <option value="">Pilih salah satu opsi...</option>
                      {(categoriesQuery.data ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} [{c.domain}]
                        </option>
                      ))}
                    </Select>
                  </div>

                  {selectedUnit && selectedCategory && !isManualNumber ? (
                    <div className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3 sm:col-span-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                            <span>Kode Penomoran Otomatis Word (.docx)</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-muted-foreground">
                            Tempelkan kode berikut pada naskah Word Anda agar sistem mengisi nomor
                            resmi secara otomatis saat dokumen disahkan.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
                        <div className="min-w-0">
                          <code className="font-mono text-sm font-bold text-primary">
                            {'{NOMOR_SURAT}'}
                          </code>
                          {wordNumberPreview ? (
                            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              Pratinjau nomor:{' '}
                              <span className="font-mono font-medium text-foreground">
                                {wordNumberPreview}
                              </span>
                            </div>
                          ) : null}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={copiedWordCode === '{NOMOR_SURAT}' ? 'secondary' : 'outline'}
                          className="h-8 shrink-0 gap-1.5 text-xs"
                          onClick={() => void handleCopyWordCode('{NOMOR_SURAT}')}
                        >
                          {copiedWordCode === '{NOMOR_SURAT}' ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-success" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Salin Kode</span>
                            </>
                          )}
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10.5px] font-medium text-muted-foreground">
                          Variabel opsional:
                        </span>
                        {OPTIONAL_WORD_PLACEHOLDERS.map((item) => {
                          const isCopied = copiedWordCode === item.code;
                          return (
                            <button
                              key={item.code}
                              type="button"
                              title={`Salin ${item.code} (${item.label})`}
                              onClick={() => void handleCopyWordCode(item.code)}
                              className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-0.5 font-mono text-[10.5px] text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                            >
                              <span>{item.code}</span>
                              {isCopied ? (
                                <Check className="h-2.5 w-2.5 text-success" />
                              ) : (
                                <Copy className="h-2.5 w-2.5 text-muted-foreground" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <Label htmlFor="doc-issued">Tanggal Terbit *</Label>
                    <Input
                      id="doc-issued"
                      type="date"
                      value={issuedDate}
                      onChange={(e) => setIssuedDate(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="doc-academic-year">Tahun Akademik</Label>
                    <Select
                      id="doc-academic-year"
                      value={effectiveAcademicYearId}
                      onChange={(e) => setAcademicYearId(e.target.value)}
                    >
                      <option value="">Tanpa Tahun Akademik</option>
                      {(academicYearsQuery.data ?? []).map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.name} ({y.semester})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="doc-vis">Aksesibilitas Berkas *</Label>
                    <Select
                      id="doc-vis"
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as VisibilityLevel)}
                    >
                      {VISIBILITY_LEVELS.map((v) => (
                        <option key={v} value={v}>
                          {v === 'internal'
                            ? 'Internal Civitas Unit'
                            : v === 'public'
                              ? 'Publik (Portal Terbuka)'
                              : 'Rahasia (Confidential)'}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="doc-desc">Ringkasan Dokumen</Label>
                    <textarea
                      id="doc-desc"
                      rows={3}
                      placeholder="Tuliskan ringkasan isi atau latar belakang penerbitan dokumen..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>

                  <div className="flex justify-end pt-1 sm:col-span-2">
                    <Button type="button" size="sm" onClick={() => setCreateStep('berkas')}>
                      Selanjutnya
                    </Button>
                  </div>
                </div>
              ) : null}

              {createStep === 'berkas' ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="doc-file">Berkas Naskah (.pdf / .docx / .doc)</Label>
                    <FileUpload
                      id="doc-file"
                      accept=".pdf,.docx,.doc"
                      value={selectedFile}
                      onChange={setSelectedFile}
                      label="Tarik berkas PDF atau Word ke sini, atau klik untuk memilih"
                      hint="Format: .pdf, .docx, .doc • Maksimal 25MB (validasi magic-bytes aktif)"
                    />
                  </div>

                  <label className="flex items-center gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={submitNow}
                      onChange={(e) => setSubmitNow(e.target.checked)}
                    />
                    <span>
                      <strong>Langsung Ajukan ke Approval</strong> (jika tidak dicentang, dokumen
                      disimpan sebagai Draf terlebih dahulu)
                    </span>
                  </label>

                  <div className="flex items-center justify-between pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setCreateStep('klasifikasi')}
                    >
                      Sebelumnya
                    </Button>
                    <Button type="button" size="sm" onClick={() => setCreateStep('borang')}>
                      Selanjutnya
                    </Button>
                  </div>
                </div>
              ) : null}

              {createStep === 'borang' ? (
                <div className="space-y-4">
                  {/* Toggle Bukti Borang Akreditasi */}
                  <div className="space-y-3 rounded-lg border border-border bg-muted/15 p-3">
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          Bukti Borang Akreditasi
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Sinkronkan otomatis ke Bank Data Borang & Portal Asesor saat disahkan.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={isBorang}
                        onChange={(e) => setIsBorang(e.target.checked)}
                      />
                    </label>

                    {isBorang ? (
                      <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label className="text-xs">Kriteria Borang Terkait</Label>
                          <StatusBadge
                            label={
                              unitInstrument ? `Instrumen: ${unitInstrument}` : 'Semua Instrumen'
                            }
                            tone={unitInstrument ? 'info' : 'neutral'}
                          />
                        </div>
                        <div className="dms-scroll-smooth grid max-h-40 gap-1.5 overflow-y-auto rounded-md border border-border bg-background p-2 sm:grid-cols-2">
                          {(criteriaQuery.data ?? []).length === 0 ? (
                            <div className="col-span-full py-3 text-center text-[11px] text-muted-foreground">
                              {unitInstrument
                                ? `Belum ada kriteria akreditasi aktif untuk instrumen ${unitInstrument}.`
                                : 'Belum ada kriteria akreditasi aktif.'}
                            </div>
                          ) : (
                            (criteriaQuery.data ?? []).map((crit) => {
                              const checked = selectedCriterionIds.includes(crit.id);
                              return (
                                <label
                                  key={crit.id}
                                  className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 text-[11px] hover:bg-accent/50"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleCriterion(crit.id)}
                                  />
                                  <span>
                                    <strong className="font-mono">{crit.code}</strong> — {crit.name}
                                    {!unitInstrument ? (
                                      <span className="ml-1 text-[10px] text-muted-foreground">
                                        ({crit.instrumentSource})
                                      </span>
                                    ) : null}
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Masa Berlaku Dokumen (Mengikuti Kebijakan Kategori) */}
                  <div className="space-y-3 rounded-lg border border-border bg-muted/15 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          Masa Berlaku Dokumen
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {selectedCategory
                            ? selectedCategory.hasExpiry
                              ? 'Kategori ini mengaktifkan pemantauan tanggal kedaluwarsa & pengingat otomatis.'
                              : 'Kategori terpilih tidak memerlukan masa berlaku.'
                            : 'Pilih kategori terlebih dahulu untuk melihat kebijakan masa berlaku.'}
                        </div>
                      </div>
                      <StatusBadge
                        label={selectedCategory?.hasExpiry ? 'Aktif' : 'Nonaktif'}
                        tone={selectedCategory?.hasExpiry ? 'info' : 'neutral'}
                      />
                    </div>

                    {selectedCategory?.hasExpiry ? (
                      <div className="grid gap-3 border-t border-border/70 pt-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="doc-exp">Tanggal Kedaluwarsa</Label>
                          <Input
                            id="doc-exp"
                            type="date"
                            value={expiredDate}
                            onChange={(e) => setExpiredDate(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>Interval Pengingat</Label>
                          <div className="flex flex-wrap gap-2 pt-1">
                            {REMINDER_INTERVALS.map((interval) => (
                              <label
                                key={interval}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-[11px] uppercase"
                              >
                                <input
                                  type="checkbox"
                                  checked={reminderIntervals.includes(interval)}
                                  onChange={() => toggleReminderInterval(interval)}
                                />
                                {interval.toUpperCase()}
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-start pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setCreateStep('berkas')}
                    >
                      Sebelumnya
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Panel Kanan: Tata Kelola Penomoran & Rantai Dokumen */}
            <div className="space-y-4 lg:col-span-4">
              <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4">
                <div className="flex items-start gap-2.5 border-b border-border/70 pb-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      Tata Kelola Penomoran
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Pengaturan penomoran & TTD basah.
                    </div>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">Nomor Manual</span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={isManualNumber}
                    disabled={selectedCategory ? !selectedCategory.allowManualNumber : false}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsManualNumber(next);
                      if (next) setRequiresWetSignature(false);
                    }}
                  />
                </label>

                {isManualNumber ? (
                  <div className="space-y-1">
                    <Input
                      id="doc-manual-num"
                      placeholder="Contoh: 012/UNIVBI.REK/SK/I/2025"
                      value={manualNumber}
                      onChange={(e) => setManualNumber(e.target.value)}
                      required
                    />
                  </div>
                ) : (
                  <div className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-2 text-[11px]">
                    <div className="font-semibold text-foreground">Penomoran Otomatis</div>
                    <div className="text-muted-foreground">Terbit otomatis saat disahkan.</div>
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">Wajib TTD Basah</span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    disabled={isManualNumber}
                    checked={isManualNumber ? false : requiresWetSignature}
                    onChange={(e) => setRequiresWetSignature(e.target.checked)}
                  />
                </label>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4">
                <div className="flex items-start gap-2.5 border-b border-border/70 pb-2.5">
                  <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="text-xs font-semibold text-foreground">Rantai Dokumen</div>
                    <div className="text-[11px] text-muted-foreground">
                      Pembaruan atau pencabutan dokumen lama.
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="doc-replaces" className="text-xs">
                    Gantikan Dokumen Lama
                  </Label>
                  <Select
                    id="doc-replaces"
                    value={replacesDocumentId}
                    onChange={(e) => setReplacesDocumentId(e.target.value)}
                  >
                    <option value="">Cari nomor surat / judul lama...</option>
                    {(replaceableDocsQuery.data?.data ?? []).map((oldDoc) => (
                      <option key={oldDoc.id} value={oldDoc.id}>
                        {oldDoc.documentNumber ? `[${oldDoc.documentNumber}] ` : ''}
                        {oldDoc.title}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          </div>

          {formError ? <div className="text-xs text-destructive">{formError}</div> : null}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={createMutation.isPending}
                onClick={() => setCreateAnother(false)}
              >
                {createMutation.isPending ? 'Menyimpan...' : 'Buat'}
              </Button>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={createMutation.isPending}
                onClick={() => setCreateAnother(true)}
              >
                Buat & buat lainnya
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
                Batal
              </Button>
            </div>
          </div>
        </form>
      </FormDialog>

      {/* Tabs multi-halaman */}
      <SegmentedTabs<DocumentTab>
        ariaLabel="Filter tab E-Arsip Dokumen"
        value={tab}
        onChange={(next) => {
          setTab(next);
          setPage(1);
        }}
        items={tabs.map((t): SegmentedTabItem<DocumentTab> => {
          const iconMap = {
            all: Layers,
            pending_me: Clock,
            public: Globe,
            internal: Building2,
            confidential: Lock,
            trash: Trash2,
          } as const;
          return {
            id: t.id,
            label: t.label,
            icon: iconMap[t.id],
          };
        })}
      />

      {/* Filters (Toolbar Ringkas + Modal Filter Lengkap 10 Kriteria) */}
      {(() => {
        const modalFilterCount =
          (unitFilter ? 1 : 0) +
          (categoryFilter ? 1 : 0) +
          (academicYearFilter ? 1 : 0) +
          (statusFilter ? 1 : 0) +
          (visibilityFilter ? 1 : 0) +
          (isBorangFilter ? 1 : 0) +
          (hasExpiryFilter ? 1 : 0) +
          (hasFileFilter ? 1 : 0) +
          (issuedFromFilter ? 1 : 0) +
          (issuedToFilter ? 1 : 0);

        const resetAllFilters = () => {
          setSearch('');
          setUnitFilter('');
          setCategoryFilter('');
          setAcademicYearFilter('');
          setStatusFilter('');
          setVisibilityFilter('');
          setIsBorangFilter('');
          setHasExpiryFilter('');
          setHasFileFilter('');
          setIssuedFromFilter('');
          setIssuedToFilter('');
          setPage(1);
        };

        return (
          <TableFilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Cari judul atau nomor dokumen..."
            activeFilterCount={(search.trim() ? 1 : 0) + modalFilterCount}
            onReset={resetAllFilters}
            resultSummary={meta ? `${meta.total} dokumen` : undefined}
            filterModalTitle="Filter Data E-Arsip Dokumen"
            filterModalDescription="Saring dokumen berdasarkan unit, kategori, tahun akademik, status, aksesibilitas, borang, masa berlaku, berkas fisik, atau rentang tanggal terbit."
            filterModalCount={modalFilterCount}
            filterModalWidthClassName="max-w-4xl"
            onResetModalFilters={() => {
              setUnitFilter('');
              setCategoryFilter('');
              setAcademicYearFilter('');
              setStatusFilter('');
              setVisibilityFilter('');
              setIsBorangFilter('');
              setHasExpiryFilter('');
              setHasFileFilter('');
              setIssuedFromFilter('');
              setIssuedToFilter('');
              setPage(1);
            }}
            filterModalContent={
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {accessibleUnits.length > 1 ? (
                  <div className="space-y-1">
                    <Label className="text-xs">Unit Kerja / Program Studi</Label>
                    <Select
                      aria-label="Filter unit kerja"
                      value={unitFilter}
                      onChange={(e) => {
                        setUnitFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Semua</option>
                      {accessibleUnits.map((u) => (
                        <option key={u.id} value={String(u.id)}>
                          {u.code} — {u.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}

                {accessibleCategories.length > 0 ? (
                  <div className="space-y-1">
                    <Label className="text-xs">Kategori Dokumen</Label>
                    <Select
                      aria-label="Filter kategori dokumen"
                      value={categoryFilter}
                      onChange={(e) => {
                        setCategoryFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Semua</option>
                      {accessibleCategories.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          [{c.code}] {c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <Label className="text-xs">Tahun Akademik</Label>
                  <Select
                    aria-label="Filter tahun akademik"
                    value={academicYearFilter}
                    onChange={(e) => {
                      setAcademicYearFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    {(academicYearsQuery.data ?? []).map((y) => (
                      <option key={y.id} value={String(y.id)}>
                        {y.name} ({y.semester})
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Status Dokumen</Label>
                  <Select
                    aria-label="Filter status dokumen"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as DocumentStatus | '');
                      setPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    {DOCUMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s] ?? s}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Tingkat Aksesibilitas</Label>
                  <Select
                    aria-label="Filter tingkat aksesibilitas"
                    value={visibilityFilter}
                    onChange={(e) => {
                      setVisibilityFilter(e.target.value as VisibilityLevel | '');
                      setPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    {accessibleVisibilities.map((v) => (
                      <option key={v} value={v}>
                        {v === 'public'
                          ? 'Publik'
                          : v === 'confidential'
                            ? 'Rahasia (Confidential)'
                            : 'Internal'}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Bukti Borang Akreditasi</Label>
                  <Select
                    aria-label="Filter bukti borang"
                    value={isBorangFilter}
                    onChange={(e) => {
                      setIsBorangFilter(e.target.value as '' | 'true' | 'false');
                      setPage(1);
                    }}
                  >
                    <option value="">Semua Dokumen</option>
                    <option value="true">Hanya Bukti Borang</option>
                    <option value="false">Dokumen Reguler (Non-Borang)</option>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Sifat Masa Berlaku</Label>
                  <Select
                    aria-label="Filter sifat masa berlaku"
                    value={hasExpiryFilter}
                    onChange={(e) => {
                      setHasExpiryFilter(e.target.value as '' | 'true' | 'false');
                      setPage(1);
                    }}
                  >
                    <option value="">Semua Jenis Dokumen</option>
                    <option value="true">Memiliki Masa Berlaku</option>
                    <option value="false">Berlaku Permanen</option>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Status Berkas Fisik</Label>
                  <Select
                    aria-label="Filter status berkas fisik"
                    value={hasFileFilter}
                    onChange={(e) => {
                      setHasFileFilter(e.target.value as '' | 'true' | 'false');
                      setPage(1);
                    }}
                  >
                    <option value="">Semua Dokumen</option>
                    <option value="true">Sudah Ada Berkas Fisik</option>
                    <option value="false">Belum Ada Berkas Fisik</option>
                  </Select>
                </div>

                <div className="hidden lg:block" />

                <div className="space-y-1">
                  <Label htmlFor="filter-issued-from" className="text-xs">
                    Terbit Dari Tanggal
                  </Label>
                  <Input
                    id="filter-issued-from"
                    type="date"
                    value={issuedFromFilter}
                    onChange={(e) => {
                      setIssuedFromFilter(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="filter-issued-to" className="text-xs">
                    Terbit Sampai Tanggal
                  </Label>
                  <Input
                    id="filter-issued-to"
                    type="date"
                    value={issuedToFilter}
                    onChange={(e) => {
                      setIssuedToFilter(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              </div>
            }
          />
        );
      })()}

      <ServerDataTable
        caption="Daftar E-Arsip Dokumen UNIVBI"
        columns={columns}
        data={items}
        page={meta?.page ?? 1}
        limit={meta?.limit ?? 20}
        total={meta?.total ?? items.length}
        isLoading={docsQuery.isPending}
        onPageChange={setPage}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          tab === 'trash'
            ? `Hapus Permanen "${deleteTarget?.title ?? ''}"?`
            : `Pindahkan "${deleteTarget?.title ?? ''}" ke Tempat Sampah?`
        }
        description={
          tab === 'trash'
            ? 'Penghapusan permanen akan menghapus baris database dan membersihkan berkas fisik yang tidak lagi direferensikan.'
            : 'Dokumen yang masih menjadi sumber pembaruan dokumen lain akan dilindungi DeletionGuard.'
        }
        confirmLabel={tab === 'trash' ? 'Hapus Permanen' : 'Pindahkan ke Sampah'}
        destructive
        isLoading={deleteMutation.isPending || forceDeleteMutation.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            if (tab === 'trash') {
              await forceDeleteMutation.mutateAsync(deleteTarget.id);
            } else {
              await deleteMutation.mutateAsync(deleteTarget.id);
            }
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
