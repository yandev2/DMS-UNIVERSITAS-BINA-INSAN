import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Link2,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FilePreviewPanel, isPreviewableDocument } from '@/components/shared/file-preview-panel';
import { FormDialog } from '@/components/shared/form-dialog';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  useAcademicYearsQuery,
  useAccreditationCriteriaQuery,
  useUnitsQuery,
} from '@/features/master/api';
import {
  getOutgoingDownloadUrl,
  getOutgoingDownloadWordUrl,
  getOutgoingStreamUrl,
  useDeleteOutgoingMutation,
  useOutgoingDetailQuery,
  useResubmitOutgoingMutation,
  useReviewOutgoingMutation,
  useUpdateOutgoingMutation,
  useUploadOutgoingFinalScanMutation,
} from '../api';
import { formatDateTimeId, outgoingStatusMeta } from '../status-helpers';
import { CorrespondenceTimeline } from './correspondence-timeline';

function formatDateId(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function OutgoingDetailPage({ id }: { id: number }) {
  const navigate = useNavigate();
  const detailQuery = useOutgoingDetailQuery(id);
  const reviewMutation = useReviewOutgoingMutation(id);
  const resubmitMutation = useResubmitOutgoingMutation(id);
  const finalScanMutation = useUploadOutgoingFinalScanMutation(id);
  const updateMutation = useUpdateOutgoingMutation(id);
  const deleteMutation = useDeleteOutgoingMutation();

  const unitsQuery = useUnitsQuery();
  const yearsQuery = useAcademicYearsQuery();

  const [reviewNote, setReviewNote] = useState('');
  const [wetOverride, setWetOverride] = useState<boolean | undefined>(undefined);
  const [finalScanFile, setFinalScanFile] = useState<File | null>(null);
  const [resubmitFile, setResubmitFile] = useState<File | null>(null);
  const [uploadScanOpen, setUploadScanOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit form state
  const [editUnitId, setEditUnitId] = useState('');
  const [editYearId, setEditYearId] = useState('');
  const [editDest, setEditDest] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editWet, setEditWet] = useState(false);
  const [editIsBorang, setEditIsBorang] = useState(false);
  const [editCriterionIds, setEditCriterionIds] = useState<number[]>([]);
  const [editErr, setEditErr] = useState<string | null>(null);

  // Preview state (supports PDF and DOCX seamlessly)
  const [showPreview, setShowPreview] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  const letter = detailQuery.data;
  const isPdfFile = Boolean(
    letter?.permissions.canStream &&
    (letter.fileName?.toLowerCase().endsWith('.pdf') || letter.status === 'published'),
  );
  const isPreviewable = Boolean(
    letter?.permissions.canStream && (isPdfFile || isPreviewableDocument(letter.fileName)),
  );

  useEffect(() => {
    if (!showPreview) setPdfBlobUrl(null);
  }, [showPreview]);

  const units = unitsQuery.data ?? [];
  const years = yearsQuery.data ?? [];
  const selectedEditUnit = units.find((u) => String(u.id) === editUnitId);
  const editUnitInstrument = selectedEditUnit?.accreditationInstrument ?? undefined;
  const editCriteriaQuery = useAccreditationCriteriaQuery(editUnitInstrument);
  const editFilteredCriteria = editCriteriaQuery.data ?? [];

  const openEditModal = () => {
    if (!letter) return;
    setEditUnitId(String(letter.unitId));
    setEditYearId(letter.academicYearId ? String(letter.academicYearId) : '');
    setEditDest(letter.destinationOrganization);
    setEditSubject(letter.subject);
    setEditDesc(letter.description ?? '');
    setEditDate(letter.letterDate);
    setEditWet(letter.requiresWetSignature);
    setEditIsBorang(letter.isBorang);
    setEditCriterionIds(letter.criteria.map((c) => c.id));
    setEditErr(null);
    setEditOpen(true);
  };

  if (detailQuery.isPending) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        Memuat detail surat keluar...
      </div>
    );
  }

  if (detailQuery.isError || !letter) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p className="text-sm text-destructive">
          {detailQuery.error instanceof Error
            ? detailQuery.error.message
            : 'Surat keluar tidak ditemukan.'}
        </p>
        <Link to="/admin/letters" className="text-xs text-primary hover:underline">
          Kembali ke Daftar Persuratan
        </Link>
      </div>
    );
  }

  const statusInfo = outgoingStatusMeta(letter.status);
  const step2Done =
    letter.status === 'waiting_signature' ||
    letter.status === 'published' ||
    Boolean(letter.letterNumber);
  const step3Done = letter.status === 'published';

  const handleReview = async (action: 'approve' | 'revision' | 'reject') => {
    setFeedback(null);
    if (action !== 'approve' && reviewNote.trim().length < 3) {
      setFeedback({
        type: 'err',
        text: 'Catatan review minimal 3 karakter wajib diisi untuk revisi atau penolakan.',
      });
      return;
    }

    try {
      await reviewMutation.mutateAsync({
        action,
        reviewNote: reviewNote.trim() || null,
        requiresWetSignature: wetOverride,
      });
      setReviewNote('');
      setFeedback({ type: 'ok', text: `Review surat keluar (${action}) berhasil diproses.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses review surat keluar.',
      });
    }
  };

  const handleUploadFinalScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalScanFile) return;
    setFeedback(null);
    try {
      await finalScanMutation.mutateAsync(finalScanFile);
      setFinalScanFile(null);
      setUploadScanOpen(false);
      setFeedback({
        type: 'ok',
        text: 'Scan final TTD basah berhasil diunggah. Surat keluar kini berstatus Terbit Resmi.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah scan final.',
      });
    }
  };

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const fd = new FormData();
    if (resubmitFile) fd.append('file', resubmitFile);
    try {
      await resubmitMutation.mutateAsync(fd);
      setResubmitFile(null);
      setFeedback({
        type: 'ok',
        text: 'Surat keluar berhasil diajukan ulang ke antrean review Humas.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengajukan ulang surat.',
      });
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditErr(null);
    try {
      await updateMutation.mutateAsync({
        unitId: Number(editUnitId),
        academicYearId: editYearId ? Number(editYearId) : null,
        destinationOrganization: editDest.trim(),
        subject: editSubject.trim(),
        description: editDesc.trim() || null,
        letterDate: editDate,
        requiresWetSignature: editWet,
        isBorang: editIsBorang,
        criterionIds: editIsBorang ? editCriterionIds : [],
      });
      setEditOpen(false);
      setFeedback({ type: 'ok', text: 'Data surat keluar berhasil diperbarui.' });
    } catch (err) {
      setEditErr(err instanceof Error ? err.message : 'Gagal memperbarui surat keluar.');
    }
  };

  const handleDelete = async () => {
    setFeedback(null);
    try {
      await deleteMutation.mutateAsync(letter.id);
      setConfirmDeleteOpen(false);
      await navigate({ to: '/admin/letters' });
    } catch (err) {
      setConfirmDeleteOpen(false);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus surat keluar.',
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Header */}
      <div className="space-y-2">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Link to="/admin/letters" className="hover:text-foreground">
            Surat Keluar
          </Link>
          <span>›</span>
          <span className="max-w-[260px] truncate text-foreground">{letter.subject}</span>
          <span>›</span>
          <span>Lihat</span>
        </nav>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Lihat {letter.subject}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {letter.permissions.canUploadFinalScan ? (
              <Button size="sm" variant="outline" onClick={() => setUploadScanOpen(true)}>
                <FileUp className="h-3.5 w-3.5" />
                <span>Unggah Scan TTD Basah</span>
              </Button>
            ) : null}
            {letter.permissions.canStream ? (
              <a
                href={getOutgoingDownloadUrl(letter.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Berkas</span>
              </a>
            ) : null}
            {letter.permissions.canDownloadWord ? (
              <a
                href={getOutgoingDownloadWordUrl(letter.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Unduh Word Asli</span>
              </a>
            ) : null}
            {letter.permissions.canEdit ? (
              <Button size="sm" onClick={openEditModal}>
                <Pencil className="h-3.5 w-3.5" />
                <span>Ubah</span>
              </Button>
            ) : null}
            {letter.permissions.canDelete ? (
              <Button variant="destructive" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {feedback ? (
        <AutoAlert
          type={feedback.type === 'ok' ? 'success' : 'error'}
          message={feedback.text}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      {/* Contextual Banner: Waiting Signature */}
      {letter.status === 'waiting_signature' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3.5">
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-foreground">
              Nomor Terbit — Menunggu TTD Basah, Cap & Scan Final
            </div>
            <p className="text-muted-foreground">
              Unduh berkas bernomor{' '}
              <span className="font-mono font-semibold text-foreground">{letter.letterNumber}</span>{' '}
              untuk dicetak, dimintakan TTD basah & cap resmi, lalu unggah scan PDF final melalui
              tombol &ldquo;Unggah Scan TTD Basah&rdquo;.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {letter.permissions.canStream ? (
              <a
                href={getOutgoingDownloadUrl(letter.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Berkas Bernomor</span>
              </a>
            ) : null}
            {letter.permissions.canUploadFinalScan ? (
              <Button size="sm" variant="outline" onClick={() => setUploadScanOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                <span>Unggah Scan Final</span>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Review Humas Action Panel */}
      {letter.permissions.canReview ? (
        <div className="space-y-3 rounded-lg border border-info-border bg-info-bg/40 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <CheckCircle2 className="h-4 w-4 text-info-fg" />
            <span>Review & Penomoran Persuratan Pusat</span>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={wetOverride ?? letter.requiresWetSignature}
              onChange={(e) => setWetOverride(e.target.checked)}
            />
            <span>Wajibkan TTD Basah (tahan di status Menunggu TTD Basah)</span>
          </label>
          <div className="space-y-1">
            <Label htmlFor="rev-note" className="text-xs">
              Catatan Review (Wajib untuk Revisi / Tolak)
            </Label>
            <textarea
              id="rev-note"
              rows={2}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Masukkan catatan koreksi atau persetujuan..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={reviewMutation.isPending}
              onClick={() => void handleReview('approve')}
            >
              Setujui & Terbitkan Nomor
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={reviewMutation.isPending}
              onClick={() => void handleReview('revision')}
            >
              Minta Revisi
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={reviewMutation.isPending}
              onClick={() => void handleReview('reject')}
            >
              Tolak
            </Button>
          </div>
        </div>
      ) : null}

      {/* Resubmit Panel */}
      {letter.permissions.canResubmit ? (
        <div className="space-y-3 rounded-lg border border-warning-border bg-warning-bg/40 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <RotateCcw className="h-4 w-4 text-warning-fg" />
            <span>Ajukan Ulang Surat (Perlu Revisi)</span>
          </div>
          {letter.reviewNote ? (
            <p className="rounded bg-warning-bg/70 px-2.5 py-1.5 text-xs text-foreground">
              <span className="font-semibold">Catatan Humas:</span> {letter.reviewNote}
            </p>
          ) : null}
          <form onSubmit={(e) => void handleResubmit(e)} className="space-y-3">
            <FileUpload
              accept=".pdf,.docx,.doc"
              value={resubmitFile}
              onChange={setResubmitFile}
              compact
              label="Unggah berkas revisi baru (opsional) atau langsung ajukan ulang"
            />
            <Button type="submit" size="sm" disabled={resubmitMutation.isPending}>
              {resubmitMutation.isPending ? 'Mengajukan ulang...' : 'Ajukan Ulang ke Humas'}
            </Button>
          </form>
        </div>
      ) : null}

      {/* Main 2-Column Layout: Identitas (Left) + Vertical Timeline (Right) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Rincian Identitas Surat Keluar */}
        <Card className="lg:col-span-8">
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-foreground">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Rincian Identitas Surat Keluar
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Informasi surat keluar unit kerja beserta nomor surat resmi yang diterbitkan per
                    unit.
                  </p>
                </div>
              </div>
              {letter.letterNumber ? (
                <span className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono text-xs font-semibold text-primary">
                  {letter.letterNumber}
                </span>
              ) : null}
            </div>

            <div>
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Perihal Surat
              </div>
              <div className="mt-1 text-sm font-semibold text-foreground">{letter.subject}</div>
            </div>

            {letter.description ? (
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Keterangan Singkat
                </div>
                <div className="mt-1 rounded-md border border-border bg-muted/20 p-3 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                  {letter.description}
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 border-t border-border pt-3 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Unit Pengaju
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.unitName} ({letter.unitCode})
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Tujuan Surat (Instansi / Pihak Eksternal)
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.destinationOrganization}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Tanggal Surat
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {formatDateId(letter.letterDate)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Diajukan Oleh
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.createdByName}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Ditinjau & Dinomori Oleh
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.reviewedByName ?? '-'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Jenis Tanda Tangan
                </div>
                <div className="mt-1">
                  <StatusBadge
                    label={letter.requiresWetSignature ? 'TTD Basah & Cap Fisik' : 'Digital / QR'}
                    tone={letter.requiresWetSignature ? 'warning' : 'info'}
                  />
                </div>
              </div>
            </div>

            {letter.isBorang || letter.criteria.length > 0 ? (
              <div className="border-t border-border pt-3">
                <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <Award className="h-3.5 w-3.5 text-primary" />
                  <span>Pemetaan Bukti Borang Akreditasi</span>
                </div>
                {letter.criteria.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {letter.criteria.map((c) => (
                      <span
                        key={c.id}
                        className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
                      >
                        [{c.instrument}] {c.code} — {c.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Ditandai sebagai Bukti Borang Akreditasi (belum ada kriteria spesifik dipilih).
                  </p>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Right: Vertical Timeline Alur & Status Pengesahan */}
        <Card className="min-w-0 lg:col-span-4">
          <CardContent className="space-y-4 p-5">
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                  <Send className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <h2 className="text-sm font-semibold leading-snug text-foreground">
                    Alur & Status Pengesahan
                  </h2>
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    Progres pengajuan hingga penomoran resmi.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
              </div>
            </div>

            <div className="relative space-y-3 border-t border-border pt-4">
              {/* Step 1 */}
              <div className="relative flex gap-3">
                <div className="flex flex-col items-center">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-success-border bg-success-bg text-success">
                    <Check className="h-4 w-4" />
                  </div>
                  <div className="mt-1 h-full w-px bg-success/40" />
                </div>
                <div className="min-w-0 flex-1 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-success">
                      1. Pengajuan Surat
                    </span>
                    <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                      {formatDateTimeId(letter.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-foreground">
                    {letter.createdByName}
                  </div>
                  <div className="text-[11px] text-muted-foreground">{letter.unitName}</div>
                </div>
              </div>

              {/* Step 2 */}
              <div className="relative flex gap-3">
                <div className="flex flex-col items-center">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                      step2Done
                        ? 'border-success-border bg-success-bg text-success'
                        : letter.status === 'rejected'
                          ? 'border-destructive/40 bg-destructive/15 text-destructive'
                          : 'border-warning-border bg-warning-bg text-warning'
                    }`}
                  >
                    {step2Done ? <Check className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                  </div>
                  <div
                    className={`mt-1 h-full w-px ${step2Done ? 'bg-success/40' : 'bg-border'}`}
                  />
                </div>
                <div className="min-w-0 flex-1 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wide ${
                        step2Done ? 'text-success' : 'text-warning'
                      }`}
                    >
                      2. Tinjauan & Nomor
                    </span>
                    {letter.reviewedAt ? (
                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                        {formatDateTimeId(letter.reviewedAt)}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-foreground">
                    {letter.reviewedByName ?? 'Menunggu Review Humas'}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {letter.letterNumber ? 'Nomor Resmi Diterbitkan' : statusInfo.label}
                  </div>
                </div>
              </div>

              {/* Step 3 */}
              <div className="relative flex gap-3">
                <div className="flex flex-col items-center">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                      step3Done
                        ? 'border-success-border bg-success-bg text-success'
                        : letter.status === 'waiting_signature'
                          ? 'border-primary/40 bg-primary/15 text-primary'
                          : 'border-border bg-muted text-muted-foreground'
                    }`}
                  >
                    {step3Done ? <Check className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                  </div>
                </div>
                <div className="min-w-0 flex-1 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wide ${
                        step3Done
                          ? 'text-success'
                          : letter.status === 'waiting_signature'
                            ? 'text-primary'
                            : 'text-muted-foreground'
                      }`}
                    >
                      3. TTD Basah, Cap & Scan
                    </span>
                    {letter.finalScanUploadedAt ? (
                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                        {formatDateTimeId(letter.finalScanUploadedAt)}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 truncate font-mono text-xs font-semibold text-foreground">
                    {letter.letterNumber ?? 'Belum Bernomor'}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {step3Done
                      ? letter.finalScanUploadedByName
                        ? `Diunggah ${letter.finalScanUploadedByName}`
                        : 'Terbit & Berstempel Sah'
                      : 'Menunggu scan PDF (Unit / Humas)'}
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Card 2: Berkas Fisik & Pratinjau Media Surat Keluar (Default Collapsed) */}
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-foreground">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Berkas Fisik & Pratinjau Media Surat Keluar
                </h2>
                <p className="text-xs text-muted-foreground">
                  Berkas surat keluar tersimpan di penyimpanan privat terenkripsi. Berkas berstempel
                  diterbitkan setelah disahkan Humas.
                </p>
              </div>
            </div>
            <StatusBadge
              label={
                letter.status === 'published'
                  ? 'Berstempel Sah & QR Code'
                  : letter.hasFile
                    ? 'Berkas Draf Pengajuan Unit (Belum Disahkan)'
                    : 'Belum Ada Berkas'
              }
              tone={
                letter.status === 'published' ? 'success' : letter.hasFile ? 'warning' : 'neutral'
              }
            />
          </div>

          {letter.permissions.canStream ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-foreground">
                      {letter.fileName ?? 'Berkas Surat Keluar'}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-primary">
                        {isPdfFile ? 'PDF' : 'DOCX'}
                      </span>
                      {letter.letterNumber ? (
                        <span className="font-mono">{letter.letterNumber}</span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isPreviewable ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={showPreview ? 'outline' : 'default'}
                      onClick={() => setShowPreview((v) => !v)}
                    >
                      {showPreview ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Tutup Pratinjau</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Pratinjau Berkas</span>
                        </>
                      )}
                    </Button>
                  ) : null}
                  {showPreview && pdfBlobUrl ? (
                    <a
                      href={pdfBlobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka di Tab Baru</span>
                    </a>
                  ) : null}
                  <a
                    href={getOutgoingDownloadUrl(letter.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Berkas</span>
                  </a>
                </div>
              </div>

              {isPreviewable ? (
                showPreview ? (
                  <FilePreviewPanel
                    streamUrl={getOutgoingStreamUrl(letter.id)}
                    downloadUrl={
                      letter.permissions.canDownloadWord
                        ? getOutgoingDownloadWordUrl(letter.id)
                        : getOutgoingDownloadUrl(letter.id)
                    }
                    title={letter.subject}
                    fileName={letter.fileName}
                    heightClassName="h-[560px]"
                    onBlobUrlReady={setPdfBlobUrl}
                  />
                ) : null
              ) : (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/10 px-6 py-8 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="mt-2.5 text-xs font-semibold text-foreground">
                    Format Berkas Belum Mendukung Pratinjau Langsung
                  </div>
                  <p className="mt-1 max-w-md text-xs text-muted-foreground">
                    Pratinjau langsung di browser mendukung format PDF dan DOCX. Silakan unduh
                    berkas untuk membukanya menggunakan Microsoft Word atau LibreOffice.
                  </p>
                  <a
                    href={
                      letter.permissions.canDownloadWord
                        ? getOutgoingDownloadWordUrl(letter.id)
                        : getOutgoingDownloadUrl(letter.id)
                    }
                    className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Berkas</span>
                  </a>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              Belum ada berkas terlampir. Silakan unggah scan PDF final setelah ditandatangani
              basah.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Card 4: Rantai Korespondensi & Riwayat Surat */}
      {letter.threadTimeline.length > 0 ? (
        <CorrespondenceTimeline
          items={letter.threadTimeline}
          currentType="outgoing_letter"
          currentId={letter.id}
        />
      ) : (
        <Card>
          <CardContent className="space-y-3 p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-foreground">
                <Link2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Rantai Korespondensi & Riwayat Surat
                </h2>
                <p className="text-xs text-muted-foreground">
                  Pelacakan opsional keterkaitan surat masuk dan surat keluar (balasan, tindak
                  lanjut, maupun susulan).
                </p>
              </div>
            </div>
            <div className="rounded-md border border-dashed border-border p-4 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Surat Mandiri</span> — surat ini belum
              terhubung sebagai balasan atau memiliki surat lanjutan.
            </div>
          </CardContent>
        </Card>
      )}

      {/* Modal: Unggah Scan Final TTD Basah */}
      <FormDialog
        open={uploadScanOpen}
        onOpenChange={setUploadScanOpen}
        title="Unggah Scan Final TTD Basah (PDF)"
        description="Unggah hasil pindaian PDF surat yang telah ditandatangani & dicap basah untuk menerbitkannya secara resmi."
        widthClassName="max-w-lg"
      >
        <form onSubmit={(e) => void handleUploadFinalScan(e)} className="space-y-4">
          <FileUpload
            accept=".pdf,application/pdf"
            value={finalScanFile}
            onChange={setFinalScanFile}
            compact
            label="Tarik scan PDF TTD basah ke sini atau klik untuk memilih"
          />
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" onClick={() => setUploadScanOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={!finalScanFile || finalScanMutation.isPending}>
              {finalScanMutation.isPending ? 'Mengunggah...' : 'Unggah Scan Final & Terbitkan'}
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Modal: Ubah Data Surat Keluar (Admin) */}
      <FormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Ubah Data Surat Keluar"
        description="Perbarui metadata surat keluar dan pemetaan bukti borang akreditasi."
        widthClassName="max-w-2xl"
      >
        <form onSubmit={(e) => void handleEditSubmit(e)} className="space-y-4">
          {editErr ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {editErr}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="edit-out-unit">Unit Pengusul *</Label>
              <Select
                id="edit-out-unit"
                value={editUnitId}
                onChange={(e) => {
                  setEditUnitId(e.target.value);
                  setEditCriterionIds([]);
                }}
                required
              >
                <option value="">-- Pilih Unit --</option>
                {units.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    [{u.code}] {u.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-out-date">Tanggal Surat *</Label>
              <DatePicker id="edit-out-date" value={editDate} onChange={setEditDate} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="edit-out-dest">Tujuan Instansi / Penerima *</Label>
              <Input
                id="edit-out-dest"
                value={editDest}
                onChange={(e) => setEditDest(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-out-year">Tahun Akademik</Label>
              <Select
                id="edit-out-year"
                value={editYearId}
                onChange={(e) => setEditYearId(e.target.value)}
              >
                <option value="">-- Opsional --</option>
                {years.map((y) => (
                  <option key={y.id} value={String(y.id)}>
                    {y.name} {y.isActive ? '(Aktif)' : ''}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="edit-out-subject">Perihal Surat *</Label>
            <Input
              id="edit-out-subject"
              value={editSubject}
              onChange={(e) => setEditSubject(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="edit-out-desc">Keterangan Tambahan</Label>
            <textarea
              id="edit-out-desc"
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={editWet}
              onChange={(e) => setEditWet(e.target.checked)}
            />
            <span>Memerlukan Tanda Tangan Basah & Cap Fisik</span>
          </label>

          <div className="space-y-2 rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={editIsBorang}
                  onChange={(e) => setEditIsBorang(e.target.checked)}
                />
                <span>Tandai sebagai Bukti Borang Akreditasi</span>
              </label>
              {editUnitInstrument ? (
                <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                  Instrumen: {editUnitInstrument}
                </span>
              ) : null}
            </div>
            {editIsBorang ? (
              editCriteriaQuery.isPending ? (
                <p className="pt-1 text-xs text-muted-foreground">Memuat kriteria borang...</p>
              ) : editFilteredCriteria.length > 0 ? (
                <div className="max-h-32 space-y-1 overflow-y-auto pt-1 text-xs">
                  {editFilteredCriteria.map((c) => (
                    <label key={c.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={editCriterionIds.includes(c.id)}
                        onChange={(e) =>
                          setEditCriterionIds((prev) =>
                            e.target.checked ? [...prev, c.id] : prev.filter((cid) => cid !== c.id),
                          )
                        }
                      />
                      <span>
                        [{c.instrumentSource}] {c.code} — {c.name}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="pt-1 text-xs text-muted-foreground">
                  Belum ada kriteria borang untuk instrumen unit ini.
                </p>
              )
            ) : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </div>
        </form>
      </FormDialog>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Pindahkan Surat Keluar ke Tempat Sampah"
        description={`Yakin ingin memindahkan surat keluar "${letter.subject}" ke Tempat Sampah? Surat masih dapat dipulihkan kembali dari tab Tempat Sampah. Surat yang masih memiliki balasan aktif tidak dapat dihapus.`}
        confirmLabel="Pindahkan ke Sampah"
        destructive
        isLoading={deleteMutation.isPending}
        onConfirm={() => handleDelete()}
      />
    </div>
  );
}
