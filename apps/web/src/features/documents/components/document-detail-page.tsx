import { useMemo, useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { REMINDER_INTERVALS, VISIBILITY_LEVELS, type VisibilityLevel } from '@dms/shared';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  GraduationCap,
  History,
  Lock,
  Pencil,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Tag,
  Upload,
  UploadCloud,
  UserCheck,
  XCircle,
  Zap,
} from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { FilePreviewPanel, isPreviewableDocument } from '@/components/shared/file-preview-panel';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { StatusBadge, type StatusTone } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  useAcademicYearsQuery,
  useAccreditationCriteriaQuery,
  useDocumentCategoriesQuery,
  useUnitsQuery,
} from '@/features/master/api';
import { formatBytes } from '@/hooks/use-file-upload';
import {
  getDocumentDownloadUrl,
  getDocumentStreamUrl,
  useApprovalActionMutation,
  useDocumentDetailQuery,
  useDocumentsListQuery,
  useResubmitDocumentMutation,
  useReturnToRevisionMutation,
  useSubmitDraftMutation,
  useUpdateDocumentMutation,
  useUploadFinalScanMutation,
} from '../api';
import {
  DocumentApprovalWaveTimeline,
  type WaveStepState,
  type WaveTimelineStep,
} from './document-approval-wave-timeline';

type DetailTab = 'info' | 'approvals' | 'audit';

const STATUS_TONE: Record<string, StatusTone> = {
  draft: 'neutral',
  waiting: 'neutral',
  pending: 'info',
  approved: 'success',
  revision: 'warning',
  waiting_signature: 'warning',
  rejected: 'danger',
  expired: 'danger',
  archived: 'neutral',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draf',
  waiting: 'Menunggu',
  pending: 'Menunggu Persetujuan',
  approved: 'Disahkan',
  revision: 'Perlu Revisi',
  waiting_signature: 'Menunggu TTD Basah & Cap',
  rejected: 'Ditolak',
  expired: 'Kedaluwarsa',
  archived: 'Arsip Pasif',
};

const VISIBILITY_LABEL: Record<string, string> = {
  public: 'Publik (Portal Terbuka)',
  internal: 'Internal Civitas Unit',
  confidential: 'Rahasia (Confidential)',
};

function formatDateTimeWib(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDateLongId(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function formatRoleLabel(role: string): string {
  return role.replace(/_/g, ' ').toUpperCase();
}

export interface DocumentDetailPageProps {
  documentId: number;
}

export function DocumentDetailPage({ documentId }: DocumentDetailPageProps) {
  const detailQuery = useDocumentDetailQuery(documentId);
  const updateDocMutation = useUpdateDocumentMutation(documentId);
  const submitDraft = useSubmitDraftMutation(documentId);
  const approvalAction = useApprovalActionMutation(documentId);
  const resubmitMutation = useResubmitDocumentMutation(documentId);
  const uploadScanMutation = useUploadFinalScanMutation(documentId);
  const returnRevisionMutation = useReturnToRevisionMutation(documentId);

  const academicYearsQuery = useAcademicYearsQuery();
  const unitsQuery = useUnitsQuery();
  const categoriesQuery = useDocumentCategoriesQuery();
  const replaceableDocsQuery = useDocumentsListQuery({ page: 1, limit: 100 });

  type EditStep = 'klasifikasi' | 'berkas' | 'borang';
  const [activeTab, setActiveTab] = useState<DetailTab>('info');
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editStep, setEditStep] = useState<EditStep>('klasifikasi');
  const [editTitle, setEditTitle] = useState('');
  const [editUnitId, setEditUnitId] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editVisibility, setEditVisibility] = useState<VisibilityLevel>('internal');
  const [editAcademicYearId, setEditAcademicYearId] = useState('');
  const [editIssuedDate, setEditIssuedDate] = useState('');
  const [editExpiredDate, setEditExpiredDate] = useState('');
  const [editReminderIntervals, setEditReminderIntervals] = useState<string[]>([
    'h60',
    'h30',
    'h7',
  ]);
  const [editIsManualNumber, setEditIsManualNumber] = useState(false);
  const [editManualNumber, setEditManualNumber] = useState('');
  const [editRequiresWetSignature, setEditRequiresWetSignature] = useState(false);
  const [editIsBorang, setEditIsBorang] = useState(false);
  const [editCriterionIds, setEditCriterionIds] = useState<number[]>([]);
  const [editReplacesDocumentId, setEditReplacesDocumentId] = useState('');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [editFeedback, setEditFeedback] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [approvalNote, setApprovalNote] = useState('');
  const [returnNote, setReturnNote] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [resubmitFile, setResubmitFile] = useState<File | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const data = detailQuery.data;

  const docUnitInstrument = useMemo(() => {
    const targetUnitId = editUnitId ? Number(editUnitId) : data?.unit.id;
    if (!targetUnitId) return undefined;
    const found = (unitsQuery.data ?? []).find((u) => u.id === targetUnitId);
    return found?.accreditationInstrument ?? undefined;
  }, [editUnitId, data, unitsQuery.data]);
  const criteriaQuery = useAccreditationCriteriaQuery(docUnitInstrument);
  const selectedEditCategory = (categoriesQuery.data ?? []).find(
    (c) => String(c.id) === editCategoryId,
  );

  const { latestRound, waveSteps } = useMemo(() => {
    if (!data) return { latestRound: 1, waveSteps: [] as WaveTimelineStep[] };
    const { document: doc, unit, uploader, approvals } = data;
    const maxRound = approvals.reduce((max, a) => Math.max(max, a.revisionRound), 1);
    const roundApprovals = approvals
      .filter((a) => a.revisionRound === maxRound)
      .sort((a, b) => a.stepOrder - b.stepOrder);

    const steps: WaveTimelineStep[] = [
      {
        id: 'submitted',
        stageLabel: 'Diajukan',
        title: uploader.name,
        subtitle: unit.name,
        timestamp: formatDateTimeWib(doc.createdAt),
        state: 'completed',
        icon: 'submitted',
      },
    ];

    for (const step of roundApprovals) {
      let state: WaveStepState = 'waiting';
      if (step.status === 'approved') state = 'completed';
      else if (step.status === 'pending') state = 'active';
      else if (step.status === 'revision') state = 'revision';
      else if (step.status === 'rejected') state = 'rejected';

      steps.push({
        id: `approval-${step.id}`,
        stageLabel: `Tingkat ${step.stepOrder} (${formatRoleLabel(step.approverRole)})`,
        title: step.approverName ?? `Menunggu ${formatRoleLabel(step.approverRole)}`,
        subtitle:
          step.approverPositionSnapshot ??
          (step.note ? step.note : (STATUS_LABEL[step.status] ?? step.status)),
        timestamp: step.approvedAt ? formatDateTimeWib(step.approvedAt) : null,
        state,
        icon: 'approval',
      });
    }

    const isNumberIssued =
      Boolean(doc.documentNumber) &&
      ['approved', 'waiting_signature', 'archived', 'expired'].includes(doc.status);

    steps.push({
      id: 'numbered',
      stageLabel: 'Nomor & QR Terbit',
      title: doc.documentNumber ?? 'Belum Bernomor',
      subtitle:
        doc.signerNameSnapshot ??
        (doc.isManualNumber ? 'Penomoran Manual' : 'Terbit otomatis saat disahkan'),
      timestamp: doc.approvedAt ? formatDateTimeWib(doc.approvedAt) : null,
      state: isNumberIssued ? 'completed' : doc.status === 'rejected' ? 'rejected' : 'waiting',
      icon: 'numbered',
    });

    if (doc.requiresWetSignature) {
      const wetDone = doc.status === 'approved' || doc.status === 'archived';
      const wetActive = doc.status === 'waiting_signature';
      steps.push({
        id: 'wet-signature',
        stageLabel: 'TTD Basah, Cap & Scan',
        title: wetDone ? 'Scan Final Terunggah' : 'Unit / Humas',
        subtitle: wetActive
          ? 'Siap unggah scan PDF final'
          : wetDone
            ? 'Naskah sah bertanda tangan basah'
            : 'Menunggu penerbitan nomor',
        timestamp: doc.finalScanUploadedAt ? formatDateTimeWib(doc.finalScanUploadedAt) : null,
        state: wetDone ? 'completed' : wetActive ? 'active' : 'waiting',
        icon: 'wet_signature',
      });
    }

    return { latestRound: maxRound, waveSteps: steps };
  }, [data]);

  if (detailQuery.isPending) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Memuat detail dokumen...
      </div>
    );
  }

  if (detailQuery.isError || !data) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive">
          {detailQuery.error instanceof Error
            ? detailQuery.error.message
            : 'Dokumen tidak ditemukan atau akses ditolak.'}
        </p>
        <Link to="/admin/documents">
          <Button variant="outline" size="sm">
            <ArrowLeft />
            Kembali ke Daftar Arsip
          </Button>
        </Link>
      </div>
    );
  }

  const {
    document: doc,
    unit,
    category,
    uploader,
    academicYear,
    files,
    approvals,
    criteria,
    permissions,
    replacedDocument,
    replacedByDocuments,
    auditLogs,
  } = data;

  const primaryFile = files.find((f) => f.isActive && f.isPrimary) ?? files[0];
  const isFilePreviewable = Boolean(
    primaryFile &&
    (primaryFile.stampedFilePath?.toLowerCase().endsWith('.pdf') ||
      isPreviewableDocument(primaryFile.originalFileName, primaryFile.mimeType) ||
      primaryFile.fileExtension === 'pdf' ||
      primaryFile.fileExtension === 'docx'),
  );

  const handleApproval = async (action: 'approve' | 'revision' | 'reject') => {
    setActionError(null);
    if (action !== 'approve' && approvalNote.trim().length < 3) {
      setActionError('Catatan wajib diisi minimal 3 karakter untuk revisi atau penolakan.');
      return;
    }
    try {
      await approvalAction.mutateAsync({ action, note: approvalNote.trim() || null });
      setApprovalNote('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memproses persetujuan');
    }
  };

  const handleUploadFinalScan = async (e: FormEvent) => {
    e.preventDefault();
    if (!scanFile) {
      setActionError('Pilih berkas PDF scan final terlebih dahulu.');
      return;
    }
    setActionError(null);
    try {
      await uploadScanMutation.mutateAsync(scanFile);
      setScanFile(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengunggah scan final');
    }
  };

  const handleResubmit = async (e: FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const fd = new FormData();
    if (resubmitFile) fd.append('file', resubmitFile);
    try {
      await resubmitMutation.mutateAsync(fd);
      setResubmitFile(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengajukan ulang revisi');
    }
  };

  const openEditModal = () => {
    setEditStep('klasifikasi');
    setEditTitle(doc.title);
    setEditUnitId(String(doc.unitId));
    setEditCategoryId(String(doc.documentCategoryId));
    setEditDescription(doc.description ?? '');
    setEditVisibility(doc.visibility as VisibilityLevel);
    setEditAcademicYearId(doc.academicYearId ? String(doc.academicYearId) : '');
    setEditIssuedDate(doc.issuedDate);
    setEditExpiredDate(doc.expiredDate ?? '');
    setEditReminderIntervals(
      Array.isArray(doc.reminderIntervals) && doc.reminderIntervals.length > 0
        ? doc.reminderIntervals
        : ['h60', 'h30', 'h7'],
    );
    setEditIsManualNumber(doc.isManualNumber);
    setEditManualNumber(doc.documentNumber ?? '');
    setEditRequiresWetSignature(doc.requiresWetSignature);
    setEditIsBorang(doc.isBorang);
    setEditCriterionIds(criteria.map((c) => c.criterionId));
    setEditReplacesDocumentId(doc.replacesDocumentId ? String(doc.replacesDocumentId) : '');
    setEditFile(null);
    setEditError(null);
    setShowEditDialog(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setEditFeedback(null);
    if (editTitle.trim().length < 3) {
      setEditStep('klasifikasi');
      setEditError('Judul dokumen minimal 3 karakter.');
      return;
    }

    const fd = new FormData();
    fd.append('title', editTitle.trim());
    if (editUnitId) fd.append('unitId', editUnitId);
    if (editCategoryId) fd.append('documentCategoryId', editCategoryId);
    fd.append('description', editDescription.trim());
    fd.append('visibility', editVisibility);
    fd.append('academicYearId', editAcademicYearId);
    fd.append('issuedDate', editIssuedDate);
    const catHasExpiry = selectedEditCategory?.hasExpiry ?? category.hasExpiry;
    if (catHasExpiry) {
      fd.append('expiredDate', editExpiredDate);
      fd.append('reminderIntervals', JSON.stringify(editReminderIntervals));
    } else {
      fd.append('expiredDate', '');
    }
    fd.append('isManualNumber', String(editIsManualNumber));
    if (editIsManualNumber) {
      fd.append('manualDocumentNumber', editManualNumber.trim());
    }
    fd.append(
      'requiresWetSignature',
      String(editIsManualNumber ? false : editRequiresWetSignature),
    );
    fd.append('isBorang', String(editIsBorang));
    fd.append('criterionIds', JSON.stringify(editIsBorang ? editCriterionIds : []));
    fd.append('replacesDocumentId', editReplacesDocumentId);
    if (editFile) fd.append('file', editFile);

    try {
      await updateDocMutation.mutateAsync(fd);
      setShowEditDialog(false);
      setEditFile(null);
      setEditFeedback('Perubahan metadata & berkas dokumen berhasil disimpan.');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui dokumen.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb dokumen"
        className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
      >
        <Link to="/admin/documents" className="hover:text-foreground">
          E-Arsip Dokumen
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="max-w-xs truncate font-medium text-foreground">{doc.title}</span>
        <ChevronRight className="h-3.5 w-3.5" />
        <span>Lihat</span>
      </nav>

      {/* Header & Tombol Aksi */}
      <PageHeader
        title={doc.title}
        description={`${doc.documentNumber ?? 'Belum Bernomor'} • ${unit.name} (${unit.code}) • ${category.name}`}
        actions={
          <>
            {permissions.canEdit ? (
              <Button size="sm" onClick={openEditModal}>
                <Pencil />
                Ubah
              </Button>
            ) : null}
            {permissions.canDownload && primaryFile ? (
              <a href={getDocumentDownloadUrl(doc.id)}>
                <Button variant="outline" size="sm">
                  <Download />
                  Unduh Berkas
                </Button>
              </a>
            ) : null}
            <Link to="/verify/$uuid" params={{ uuid: doc.uuid }}>
              <Button variant="outline" size="sm">
                <QrCode />
                Verifikasi QR
              </Button>
            </Link>
            <Link to="/admin/documents">
              <Button variant="ghost" size="sm">
                <ArrowLeft />
                Daftar Arsip
              </Button>
            </Link>
          </>
        }
      />

      {editFeedback ? (
        <AutoAlert type="success" message={editFeedback} onClose={() => setEditFeedback(null)} />
      ) : null}

      <FormDialog
        open={showEditDialog}
        onOpenChange={setShowEditDialog}
        title="Ubah Dokumen Arsip"
        description="Perbarui klasifikasi, berkas PDF/Word, tata kelola penomoran, borang akreditasi, serta rantai dokumen."
        widthClassName="max-w-6xl"
      >
        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Panel Kiri: Wizard 3 Langkah (identik dengan Form Create) */}
            <div className="space-y-4 rounded-xl border border-border bg-card/60 p-4 lg:col-span-8">
              <SegmentedTabs<EditStep>
                ariaLabel="Langkah ubah dokumen arsip"
                value={editStep}
                onChange={setEditStep}
                className="w-full justify-between sm:w-auto"
                items={[
                  { id: 'klasifikasi', label: '1. Klasifikasi', icon: FileText },
                  { id: 'berkas', label: '2. Unggah Berkas', icon: UploadCloud },
                  { id: 'borang', label: '3. Borang & Berlaku', icon: GraduationCap },
                ]}
              />

              {editStep === 'klasifikasi' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="edit-doc-title">Judul Dokumen *</Label>
                    <Input
                      id="edit-doc-title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="edit-doc-unit">Unit Kerja / Prodi *</Label>
                    <Select
                      id="edit-doc-unit"
                      value={editUnitId}
                      onChange={(e) => {
                        setEditUnitId(e.target.value);
                        setEditCriterionIds([]);
                      }}
                      required
                    >
                      {(unitsQuery.data ?? []).map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.code} — {u.name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="edit-doc-cat">Kategori Dokumen *</Label>
                    <Select
                      id="edit-doc-cat"
                      value={editCategoryId}
                      onChange={(e) => {
                        setEditCategoryId(e.target.value);
                        const found = (categoriesQuery.data ?? []).find(
                          (c) => String(c.id) === e.target.value,
                        );
                        if (found && !found.hasExpiry) {
                          setEditExpiredDate('');
                        }
                      }}
                      required
                    >
                      {(categoriesQuery.data ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} [{c.domain}]
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="edit-doc-issued">Tanggal Terbit *</Label>
                    <Input
                      id="edit-doc-issued"
                      type="date"
                      value={editIssuedDate}
                      onChange={(e) => setEditIssuedDate(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="edit-doc-year">Tahun Akademik</Label>
                    <Select
                      id="edit-doc-year"
                      value={editAcademicYearId}
                      onChange={(e) => setEditAcademicYearId(e.target.value)}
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
                    <Label htmlFor="edit-doc-vis">Aksesibilitas Berkas *</Label>
                    <Select
                      id="edit-doc-vis"
                      value={editVisibility}
                      onChange={(e) => setEditVisibility(e.target.value as VisibilityLevel)}
                    >
                      {VISIBILITY_LEVELS.map((v) => (
                        <option key={v} value={v}>
                          {VISIBILITY_LABEL[v] ?? v}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="edit-doc-desc">Ringkasan Dokumen</Label>
                    <textarea
                      id="edit-doc-desc"
                      rows={3}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>

                  <div className="flex justify-end pt-1 sm:col-span-2">
                    <Button type="button" size="sm" onClick={() => setEditStep('berkas')}>
                      Selanjutnya
                    </Button>
                  </div>
                </div>
              ) : null}

              {editStep === 'berkas' ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-doc-file">
                      Ganti Berkas Naskah (.pdf / .docx / .doc — Opsional)
                    </Label>
                    <FileUpload
                      id="edit-doc-file"
                      accept=".pdf,.docx,.doc"
                      value={editFile}
                      onChange={setEditFile}
                      label="Tarik berkas pengganti ke sini atau klik untuk memilih (kosongkan jika tidak diganti)"
                      hint={
                        primaryFile
                          ? `Berkas aktif saat ini: ${primaryFile.standardizedFileName} (${formatBytes(primaryFile.fileSize)})`
                          : 'Format: .pdf, .docx, .doc • Maksimal 25MB'
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditStep('klasifikasi')}
                    >
                      Sebelumnya
                    </Button>
                    <Button type="button" size="sm" onClick={() => setEditStep('borang')}>
                      Selanjutnya
                    </Button>
                  </div>
                </div>
              ) : null}

              {editStep === 'borang' ? (
                <div className="space-y-4">
                  <div className="space-y-3 rounded-lg border border-border bg-muted/15 p-3">
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          Bukti Borang Akreditasi
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Sinkronkan otomatis ke Bank Data Borang & Portal Asesor.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={editIsBorang}
                        onChange={(e) => setEditIsBorang(e.target.checked)}
                      />
                    </label>

                    {editIsBorang ? (
                      <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-xs">Kriteria Borang Terkait</Label>
                          <StatusBadge
                            label={
                              docUnitInstrument
                                ? `Instrumen: ${docUnitInstrument}`
                                : 'Semua Instrumen'
                            }
                            tone={docUnitInstrument ? 'info' : 'neutral'}
                          />
                        </div>
                        <div className="dms-scroll-smooth grid max-h-40 gap-1.5 overflow-y-auto rounded-md border border-border bg-background p-2 sm:grid-cols-2">
                          {(criteriaQuery.data ?? []).map((crit) => {
                            const checked = editCriterionIds.includes(crit.id);
                            return (
                              <label
                                key={crit.id}
                                className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 text-[11px] hover:bg-accent/50"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setEditCriterionIds((prev) =>
                                      prev.includes(crit.id)
                                        ? prev.filter((id) => id !== crit.id)
                                        : [...prev, crit.id],
                                    )
                                  }
                                />
                                <span>
                                  <strong className="font-mono">{crit.code}</strong> — {crit.name}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-3 rounded-lg border border-border bg-muted/15 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          Masa Berlaku Dokumen
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {(selectedEditCategory?.hasExpiry ?? category.hasExpiry)
                            ? 'Kategori ini mengaktifkan pemantauan tanggal kedaluwarsa.'
                            : 'Kategori terpilih berlaku permanen.'}
                        </div>
                      </div>
                      <StatusBadge
                        label={
                          (selectedEditCategory?.hasExpiry ?? category.hasExpiry)
                            ? 'Aktif'
                            : 'Nonaktif'
                        }
                        tone={
                          (selectedEditCategory?.hasExpiry ?? category.hasExpiry)
                            ? 'info'
                            : 'neutral'
                        }
                      />
                    </div>

                    {(selectedEditCategory?.hasExpiry ?? category.hasExpiry) ? (
                      <div className="grid gap-3 border-t border-border/70 pt-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="edit-doc-exp">Tanggal Kedaluwarsa</Label>
                          <Input
                            id="edit-doc-exp"
                            type="date"
                            value={editExpiredDate}
                            onChange={(e) => setEditExpiredDate(e.target.value)}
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
                                  checked={editReminderIntervals.includes(interval)}
                                  onChange={() =>
                                    setEditReminderIntervals((prev) =>
                                      prev.includes(interval)
                                        ? prev.filter((item) => item !== interval)
                                        : [...prev, interval],
                                    )
                                  }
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
                      onClick={() => setEditStep('berkas')}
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
                    checked={editIsManualNumber}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEditIsManualNumber(next);
                      if (next) setEditRequiresWetSignature(false);
                    }}
                  />
                </label>

                {editIsManualNumber ? (
                  <div className="space-y-1">
                    <Label htmlFor="edit-doc-manual-num" className="text-xs">
                      Nomor Dokumen Manual
                    </Label>
                    <Input
                      id="edit-doc-manual-num"
                      value={editManualNumber}
                      onChange={(e) => setEditManualNumber(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-2 text-[11px]">
                    <div className="font-semibold text-foreground">Penomoran Otomatis</div>
                    <div className="text-muted-foreground">
                      {doc.documentNumber
                        ? `Nomor: ${doc.documentNumber}`
                        : 'Terbit otomatis saat disahkan.'}
                    </div>
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">Wajib TTD Basah</span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    disabled={editIsManualNumber}
                    checked={editIsManualNumber ? false : editRequiresWetSignature}
                    onChange={(e) => setEditRequiresWetSignature(e.target.checked)}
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
                  <Label htmlFor="edit-doc-replaces" className="text-xs">
                    Gantikan Dokumen Lama
                  </Label>
                  <Select
                    id="edit-doc-replaces"
                    value={editReplacesDocumentId}
                    onChange={(e) => setEditReplacesDocumentId(e.target.value)}
                  >
                    <option value="">Tidak menggantikan dokumen lain</option>
                    {(replaceableDocsQuery.data?.data ?? [])
                      .filter((d) => d.id !== doc.id)
                      .map((oldDoc) => (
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

          {editError ? <p className="text-xs text-destructive">{editError}</p> : null}

          <div className="flex items-center gap-2 border-t border-border pt-3">
            <Button type="submit" size="sm" disabled={updateDocMutation.isPending}>
              {updateDocMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowEditDialog(false)}
            >
              Batal
            </Button>
          </div>
        </form>
      </FormDialog>

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {actionError}
        </div>
      ) : null}

      {/* ==================== BANNER AKSI KONTEKSTUAL ==================== */}
      {doc.status === 'draft' && permissions.canEdit ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-foreground">
              Dokumen Masih Berstatus Draf
            </div>
            <p className="text-xs text-muted-foreground">
              Ajukan sekarang untuk memulai alur persetujuan kategori {category.name}.
            </p>
          </div>
          <Button
            size="sm"
            disabled={submitDraft.isPending}
            onClick={() => void submitDraft.mutateAsync()}
          >
            <Send />
            Ajukan ke Alur Persetujuan
          </Button>
        </div>
      ) : null}

      {permissions.canApproveCurrentStep ? (
        <div className="space-y-3 rounded-lg border border-primary/35 bg-primary/5 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <FileCheck2 className="h-4 w-4" />
            Giliran Persetujuan Anda (Tahap {doc.currentStep} / {doc.totalSteps})
          </div>
          <div className="space-y-1">
            <Label htmlFor="approval-note" className="text-xs">
              Catatan Persetujuan / Revisi
            </Label>
            <Input
              id="approval-note"
              placeholder="Wajib diisi minimal 3 karakter jika meminta revisi atau menolak..."
              value={approvalNote}
              onChange={(e) => setApprovalNote(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={approvalAction.isPending}
              onClick={() => void handleApproval('approve')}
            >
              <CheckCircle2 />
              Setujui Tahap Ini
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={approvalAction.isPending}
              onClick={() => void handleApproval('revision')}
            >
              <RotateCcw />
              Minta Revisi
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={approvalAction.isPending}
              onClick={() => void handleApproval('reject')}
            >
              <XCircle />
              Tolak Final
            </Button>
          </div>
        </div>
      ) : null}

      {doc.status === 'waiting_signature' ? (
        <div className="space-y-4 rounded-lg border border-primary/35 bg-primary/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <FileText className="h-4 w-4" />
                Nomor Resmi Terbit — Menunggu TTD Basah, Cap & Unggahan Scan Final
              </div>
              <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                Substansi disetujui dengan nomor{' '}
                <strong className="font-mono text-foreground">{doc.documentNumber}</strong>. Unduh
                berkas bernomor untuk dicetak, mintakan TTD basah pimpinan & cap resmi Humas, lalu
                unggah scan PDF final di bawah ini.
              </p>
            </div>
            {permissions.canDownload && primaryFile ? (
              <a href={getDocumentDownloadUrl(doc.id)}>
                <Button size="sm">
                  <Download />
                  Unduh Berkas Bernomor untuk Dicetak
                </Button>
              </a>
            ) : null}
          </div>

          {permissions.canUploadFinalScan ? (
            <div className="space-y-3 border-t border-border/70 pt-3">
              <form onSubmit={(e) => void handleUploadFinalScan(e)} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="final-scan-pdf" className="text-xs">
                    Unggah Scan PDF Final Bertanda Tangan Basah (.pdf)
                  </Label>
                  <FileUpload
                    id="final-scan-pdf"
                    accept=".pdf,application/pdf"
                    value={scanFile}
                    onChange={setScanFile}
                    compact
                    label="Tarik scan PDF bertanda tangan basah ke sini atau klik untuk memilih"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!scanFile || uploadScanMutation.isPending}
                >
                  <Upload />
                  {uploadScanMutation.isPending ? 'Mengesahkan...' : 'Unggah Scan Final & Sahkan'}
                </Button>
              </form>

              <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                <Input
                  className="max-w-sm text-xs"
                  placeholder="Alasan kembalikan ke revisi (minimal 3 karakter)..."
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={returnRevisionMutation.isPending || returnNote.trim().length < 3}
                  onClick={() => void returnRevisionMutation.mutateAsync(returnNote.trim())}
                >
                  <RotateCcw />
                  Kembalikan ke Revisi
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {doc.status === 'revision' && permissions.canEdit ? (
        <div className="space-y-3 rounded-lg border border-warning-border bg-warning-bg/40 p-4">
          <div className="text-xs font-semibold text-warning-fg">Dokumen Memerlukan Revisi</div>
          <form onSubmit={(e) => void handleResubmit(e)} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="resubmit-file" className="text-xs">
                Berkas Perbaikan (.pdf / .docx — Opsional)
              </Label>
              <FileUpload
                id="resubmit-file"
                accept=".pdf,.docx,.doc"
                value={resubmitFile}
                onChange={setResubmitFile}
                compact
                label="Tarik berkas perbaikan (opsional) ke sini atau klik untuk memilih"
              />
            </div>
            <Button type="submit" size="sm" disabled={resubmitMutation.isPending}>
              <Send />
              Ajukan Ulang Revisi
            </Button>
          </form>
        </div>
      ) : null}

      {/* ==================== 3 TAB INFORMASI, RIWAYAT & AUDIT ==================== */}
      <SegmentedTabs<DetailTab>
        ariaLabel="Tab detail dokumen"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'info', label: 'Informasi Naskah Dinas & Berkas', icon: FileText },
          {
            id: 'approvals',
            label: 'Riwayat Alur Persetujuan',
            icon: CheckCircle2,
            badge: approvals.length,
          },
          {
            id: 'audit',
            label: 'Catatan Keamanan & Aktivitas',
            icon: Shield,
            badge: auditLogs.length,
          },
        ]}
      />

      {/* TAB 1: INFORMASI NASKAH DINAS & BERKAS */}
      {activeTab === 'info' ? (
        <div className="space-y-5">
          {/* Grid Bersebelahan: Identitas Resmi (Kiri) + Timeline Alur Pengesahan Vertikal (Kanan) */}
          <div className="grid items-start gap-5 lg:grid-cols-12">
            {/* Kiri: Identitas Resmi & Klasifikasi */}
            <Card className="min-w-0 lg:col-span-7 xl:col-span-8">
              <CardHeader className="border-b border-border/70 pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-primary">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div>
                      <CardTitle className="text-sm">
                        Identitas Resmi & Klasifikasi Naskah Dinas
                      </CardTitle>
                      <CardDescription>
                        Informasi nomor surat, kepemilikan unit kerja, dan ringkasan isi dokumen.
                      </CardDescription>
                    </div>
                  </div>
                  {doc.documentNumber ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono text-xs font-semibold text-primary">
                      <Tag className="h-3.5 w-3.5" />
                      {doc.documentNumber}
                    </span>
                  ) : null}
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-5">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Judul Dokumen / Nama Naskah Dinas
                  </div>
                  <div className="text-sm font-semibold text-foreground">{doc.title}</div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Ringkasan / Abstrak Naskah Dinas
                  </div>
                  <div className="rounded-lg border border-border/80 bg-muted/20 px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
                    {doc.description?.trim() || 'Tidak ada ringkasan tambahan untuk dokumen ini.'}
                  </div>
                </div>

                <div className="grid gap-x-8 gap-y-4 border-t border-border/70 pt-4 sm:grid-cols-2">
                  {/* Kolom Kiri */}
                  <div className="space-y-4">
                    <div className="space-y-1 border-b border-border/50 pb-3">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Unit Kerja / Pengusul
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span>{unit.name}</span>
                        <span className="font-mono text-[11px] font-normal text-muted-foreground">
                          ({unit.code})
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1 border-b border-border/50 pb-3">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Kategori Klasifikasi
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                        <Tag className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span>{category.name}</span>
                        <StatusBadge label={category.domain} tone="info" />
                      </div>
                    </div>

                    <div className="space-y-1 border-b border-border/50 pb-3">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Tahun Akademik
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span>
                          {academicYear
                            ? `${academicYear.name} (${academicYear.semester})`
                            : 'Tidak terikat tahun akademik'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Tingkat Aksesibilitas Berkas
                      </div>
                      <div>
                        <StatusBadge
                          label={VISIBILITY_LABEL[doc.visibility] ?? doc.visibility}
                          tone={
                            doc.visibility === 'confidential'
                              ? 'danger'
                              : doc.visibility === 'public'
                                ? 'success'
                                : 'info'
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {/* Kolom Kanan */}
                  <div className="space-y-4">
                    <div className="space-y-1 border-b border-border/50 pb-3">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Pejabat Pengesah / Penandatangan
                      </div>
                      <div className="flex items-start gap-2 text-xs">
                        <UserCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <div>
                          <div className="font-semibold text-foreground">
                            {doc.signerNameSnapshot ?? 'Belum disahkan'}
                          </div>
                          {doc.signerPositionSnapshot ? (
                            <div className="text-[11px] text-muted-foreground">
                              {doc.signerPositionSnapshot}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1 border-b border-border/50 pb-3">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Tanggal Terbit / Pengesahan Resmi
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span>{formatDateLongId(doc.approvedAt ?? doc.issuedDate)}</span>
                      </div>
                    </div>

                    <div className="space-y-1 border-b border-border/50 pb-3">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Metode Penomoran Naskah
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={doc.isManualNumber ? 'Nomor Manual' : 'Otomatis Sistem'}
                          tone={doc.isManualNumber ? 'warning' : 'success'}
                        />
                        {doc.requiresWetSignature ? (
                          <StatusBadge label="Wajib TTD Basah" tone="info" />
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Masa Berlaku Dokumen
                      </div>
                      <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        {doc.hasExpiry && doc.expiredDate ? (
                          <span>Berlaku s/d {formatDateLongId(doc.expiredDate)}</span>
                        ) : (
                          <StatusBadge label="Berlaku Permanen" tone="info" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Kanan: Pelacakan Alur & Timeline Vertikal (AnimatedBeam9) */}
            <Card className="min-w-0 lg:col-span-5 xl:col-span-4">
              <CardHeader className="space-y-3 border-b border-border/70 pb-3.5">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                    <Send className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <CardTitle className="text-sm leading-snug">Alur & Status Pengesahan</CardTitle>
                    <CardDescription className="leading-snug">
                      Progres persetujuan hingga penomoran resmi.
                    </CardDescription>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {approvals.length > 0 ? (
                    <StatusBadge label={`Putaran Ke-${latestRound}`} tone="warning" />
                  ) : null}
                  <StatusBadge
                    label={STATUS_LABEL[doc.status] ?? doc.status}
                    tone={STATUS_TONE[doc.status] ?? 'info'}
                  />
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <DocumentApprovalWaveTimeline steps={waveSteps} />
              </CardContent>
            </Card>
          </div>

          {/* Berkas Fisik Dokumen (Storage Privat) */}
          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-primary">
                    <Lock className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle className="text-sm">Berkas Fisik Dokumen (Storage Privat)</CardTitle>
                    <CardDescription>
                      Berkas disimpan di direktori privat terkelola dengan penamaan baku otomatis.
                    </CardDescription>
                  </div>
                </div>
                {primaryFile?.stampedFilePath ? (
                  <StatusBadge label="Berstempel Sah & QR Code Keabsahan" tone="success" />
                ) : null}
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-5">
              {primaryFile ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                        <FileText className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">
                          {primaryFile.standardizedFileName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-primary">
                            {primaryFile.fileExtension}
                          </span>
                          <span>{formatBytes(primaryFile.fileSize)}</span>
                          <span>•</span>
                          <span className="truncate">Asli: {primaryFile.originalFileName}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isFilePreviewable ? (
                        <Button
                          type="button"
                          size="sm"
                          variant={showPreview ? 'secondary' : 'default'}
                          onClick={() => setShowPreview((prev) => !prev)}
                        >
                          <Eye />
                          {showPreview ? 'Tutup Pratinjau' : 'Pratinjau Berkas'}
                        </Button>
                      ) : null}
                      {permissions.canDownload ? (
                        <a href={getDocumentDownloadUrl(doc.id)}>
                          <Button variant="outline" size="sm">
                            <Download />
                            Unduh Berkas
                          </Button>
                        </a>
                      ) : null}
                    </div>
                  </div>

                  {showPreview && isFilePreviewable ? (
                    <FilePreviewPanel
                      streamUrl={getDocumentStreamUrl(doc.id)}
                      downloadUrl={
                        permissions.canDownload ? getDocumentDownloadUrl(doc.id) : undefined
                      }
                      title={doc.title}
                      fileName={primaryFile.standardizedFileName || primaryFile.originalFileName}
                      mimeType={primaryFile.mimeType}
                      heightClassName="h-[540px]"
                    />
                  ) : null}

                  {primaryFile.stampedFileHashSha256 || primaryFile.fileHashSha256 ? (
                    <div className="space-y-1 rounded-lg border border-border/80 bg-muted/15 px-3.5 py-2.5 font-mono text-[11px]">
                      {primaryFile.stampedFileHashSha256 ? (
                        <div className="break-all text-foreground">
                          <span className="font-semibold text-primary">
                            SHA-256 Final (Ber-QR):
                          </span>{' '}
                          {primaryFile.stampedFileHashSha256}
                        </div>
                      ) : null}
                      {primaryFile.fileHashSha256 ? (
                        <div className="break-all text-muted-foreground">
                          <span className="font-semibold">SHA-256 Draf Awal:</span>{' '}
                          {primaryFile.fileHashSha256}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                  Belum ada berkas fisik yang diunggah untuk dokumen ini.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Grid 2 Kartu Bawah: Borang Akreditasi & Rantai Revisi Naskah Dinas */}
          <div className="grid gap-5 md:grid-cols-2">
            {/* Borang Akreditasi */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-violet">
                    <GraduationCap className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle className="text-sm">Borang Akreditasi (BAN-PT / LAM)</CardTitle>
                    <CardDescription>Pemetaan ke instrumen kriteria akreditasi.</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                  <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Status Instrumen Akreditasi
                  </div>
                  {doc.isBorang ? (
                    <div className="space-y-2">
                      <StatusBadge label="Bukti Borang Akreditasi Aktif" tone="success" />
                      {criteria.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {criteria.map((c) => (
                            <span
                              key={c.criterionId}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground"
                            >
                              <strong className="font-mono text-primary">{c.code}</strong>
                              <span>{c.name}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Belum dipetakan ke kriteria spesifik.
                        </p>
                      )}
                    </div>
                  ) : (
                    <StatusBadge label="Dokumen Operasional Reguler" tone="neutral" />
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Rantai Revisi Naskah Dinas */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-warning">
                    <RefreshCw className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle className="text-sm">Rantai Revisi Naskah Dinas</CardTitle>
                    <CardDescription>
                      Pelacakan keterkaitan dengan naskah dinas terdahulu.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="space-y-2.5 rounded-lg border border-border/80 bg-muted/20 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Status Keterkaitan
                  </div>
                  {!replacedDocument &&
                  (!replacedByDocuments || replacedByDocuments.length === 0) ? (
                    <p className="font-medium text-foreground">
                      Dokumen Mandiri — bukan merupakan revisi atau pengganti naskah dinas
                      terdahulu.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {replacedDocument ? (
                        <div className="space-y-1">
                          <div className="text-[11px] text-muted-foreground">
                            Menggantikan Dokumen Lama:
                          </div>
                          <Link
                            to="/admin/documents/$id"
                            params={{ id: String(replacedDocument.id) }}
                            className="block rounded-md border border-border bg-card p-2 transition-colors hover:border-primary/50"
                          >
                            <div className="font-semibold text-foreground">
                              {replacedDocument.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <span className="font-mono">
                                {replacedDocument.documentNumber ?? 'Belum Bernomor'}
                              </span>
                              <StatusBadge
                                label={
                                  STATUS_LABEL[replacedDocument.status] ?? replacedDocument.status
                                }
                                tone={STATUS_TONE[replacedDocument.status] ?? 'neutral'}
                              />
                            </div>
                          </Link>
                        </div>
                      ) : null}

                      {replacedByDocuments && replacedByDocuments.length > 0 ? (
                        <div className="space-y-1">
                          <div className="text-[11px] text-muted-foreground">Digantikan Oleh:</div>
                          {replacedByDocuments.map((newer) => (
                            <Link
                              key={newer.id}
                              to="/admin/documents/$id"
                              params={{ id: String(newer.id) }}
                              className="block rounded-md border border-border bg-card p-2 transition-colors hover:border-primary/50"
                            >
                              <div className="font-semibold text-foreground">{newer.title}</div>
                              <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                <span className="font-mono">
                                  {newer.documentNumber ?? 'Belum Bernomor'}
                                </span>
                                <StatusBadge
                                  label={STATUS_LABEL[newer.status] ?? newer.status}
                                  tone={STATUS_TONE[newer.status] ?? 'neutral'}
                                />
                              </div>
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    Diunggah oleh <strong className="text-foreground">{uploader.name}</strong>
                  </span>
                  <span>{formatDateTimeWib(doc.createdAt)} WIB</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {/* TAB 2: RIWAYAT ALUR PERSETUJUAN */}
      {activeTab === 'approvals' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Riwayat Alur Persetujuan ({approvals.length})
            </CardTitle>
            <CardDescription>
              Seluruh putaran evaluasi dan catatan persetujuan dari pejabat berwenang.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {approvals.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                Dokumen ini tidak memerlukan alur persetujuan berjenjang.
              </div>
            ) : (
              approvals.map((step) => (
                <div
                  key={step.id}
                  className="space-y-1.5 rounded-lg border border-border bg-muted/15 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-foreground">
                      Putaran {step.revisionRound} • Tahap {step.stepOrder}:{' '}
                      {formatRoleLabel(step.approverRole)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {step.approvedAt ? (
                        <span className="text-[11px] text-muted-foreground">
                          {formatDateTimeWib(step.approvedAt)} WIB
                        </span>
                      ) : null}
                      <StatusBadge
                        label={STATUS_LABEL[step.status] ?? step.status}
                        tone={STATUS_TONE[step.status] ?? 'neutral'}
                      />
                    </div>
                  </div>
                  {step.approverName ? (
                    <div className="text-muted-foreground">
                      Pejabat: <strong className="text-foreground">{step.approverName}</strong>
                      {step.approverPositionSnapshot ? ` (${step.approverPositionSnapshot})` : ''}
                    </div>
                  ) : null}
                  {step.note ? (
                    <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-foreground">
                      Catatan: {step.note}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* TAB 3: CATATAN KEAMANAN & AKTIVITAS */}
      {activeTab === 'audit' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <History className="h-4 w-4 text-primary" />
              Catatan Keamanan & Aktivitas Dokumen ({auditLogs.length})
            </CardTitle>
            <CardDescription>
              Rekam jejak audit forensik (append-only) untuk seluruh aktivitas pada dokumen ini.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {auditLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                Belum ada catatan aktivitas yang terekam untuk dokumen ini.
              </div>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-muted/15 p-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                        <Zap className="h-3 w-3" />
                        {log.event ?? log.logName ?? 'activity'}
                      </span>
                      <span className="font-medium text-foreground">{log.description}</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Oleh:{' '}
                      <strong className="text-foreground">{log.causerName ?? 'Sistem'}</strong>
                      {log.ipAddress ? ` • IP: ${log.ipAddress}` : ''}
                    </div>
                  </div>
                  <div className="text-[11px] tabular-nums text-muted-foreground">
                    {formatDateTimeWib(log.createdAt)} WIB
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
