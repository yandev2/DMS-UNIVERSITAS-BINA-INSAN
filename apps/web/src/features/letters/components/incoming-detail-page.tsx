import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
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
  Inbox,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { LetterPriority } from '@dms/shared';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FilePreviewPanel } from '@/components/shared/file-preview-panel';
import { FormDialog } from '@/components/shared/form-dialog';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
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
  getIncomingDownloadUrl,
  getIncomingStreamUrl,
  useDeleteIncomingMutation,
  useIncomingDetailQuery,
  useMarkIncomingReadMutation,
  useUpdateIncomingMutation,
  useUploadIncomingScanMutation,
} from '../api';
import {
  formatDateTimeId,
  incomingStatusMeta,
  priorityMeta,
  recipientStepStatusMeta,
} from '../status-helpers';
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

interface IncomingRecipientLogRow {
  id: number;
  stepOrder: number;
  recipientName: string;
  recipientEmail: string | null;
  recipientPositionSnapshot: string | null;
  status: string;
  readAt: string | null;
  openedAt: string | null;
  notifiedAt: string | null;
  dispositionNote: string | null;
  instructionNote: string | null;
}

const RECIPIENT_LOG_COLUMNS: ColumnDef<DmsTableFeatures, IncomingRecipientLogRow, unknown>[] = [
  {
    accessorKey: 'stepOrder',
    header: 'Urutan',
    cell: ({ row }) => (
      <span className="text-xs font-semibold">Tahap {row.original.stepOrder}</span>
    ),
  },
  {
    accessorKey: 'recipientName',
    header: 'Pejabat Penerima',
    cell: ({ row }) => (
      <div className="text-xs">
        <div className="font-semibold text-foreground">{row.original.recipientName}</div>
        <div className="text-[11px] text-muted-foreground">
          {row.original.recipientPositionSnapshot ?? row.original.recipientEmail}
        </div>
      </div>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Status Baca',
    cell: ({ row }) => {
      const st = recipientStepStatusMeta(row.original.status);
      return <StatusBadge label={st.label} tone={st.tone} />;
    },
  },
  {
    id: 'timestamp',
    header: 'Waktu',
    cell: ({ row }) => {
      const rec = row.original;
      return (
        <span className="text-xs text-muted-foreground">
          {rec.readAt
            ? `Dibaca: ${formatDateTimeId(rec.readAt)}`
            : rec.openedAt
              ? `Dibuka: ${formatDateTimeId(rec.openedAt)}`
              : rec.notifiedAt
                ? `Dikirim: ${formatDateTimeId(rec.notifiedAt)}`
                : '-'}
        </span>
      );
    },
  },
  {
    id: 'note',
    header: 'Catatan Disposisi',
    cell: ({ row }) => (
      <span className="text-xs text-foreground">
        {row.original.dispositionNote ?? row.original.instructionNote ?? '—'}
      </span>
    ),
  },
];

export function IncomingDetailPage({ id }: { id: number }) {
  const navigate = useNavigate();
  const detailQuery = useIncomingDetailQuery(id);
  const markReadMutation = useMarkIncomingReadMutation(id);
  const uploadScanMutation = useUploadIncomingScanMutation(id);
  const updateMutation = useUpdateIncomingMutation(id);
  const deleteMutation = useDeleteIncomingMutation();

  const unitsQuery = useUnitsQuery();
  const yearsQuery = useAcademicYearsQuery();

  const [dispositionNote, setDispositionNote] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [uploadScanOpen, setUploadScanOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit form state
  const [editUnitId, setEditUnitId] = useState('');
  const [editYearId, setEditYearId] = useState('');
  const [editSender, setEditSender] = useState('');
  const [editExtNum, setEditExtNum] = useState('');
  const [editExtDate, setEditExtDate] = useState('');
  const [editReceivedDate, setEditReceivedDate] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editPriority, setEditPriority] = useState<LetterPriority>('biasa');
  const [editIsBorang, setEditIsBorang] = useState(false);
  const [editCriterionIds, setEditCriterionIds] = useState<number[]>([]);
  const [editErr, setEditErr] = useState<string | null>(null);

  // Preview state (default closed; fetches PDF or DOCX when opened)
  const [showPreview, setShowPreview] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  const letter = detailQuery.data;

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
    setEditSender(letter.senderName);
    setEditExtNum(letter.externalLetterNumber ?? '');
    setEditExtDate(letter.externalLetterDate ?? '');
    setEditReceivedDate(letter.receivedDate);
    setEditSubject(letter.subject);
    setEditSummary(letter.summary ?? '');
    setEditPriority(letter.priority);
    setEditIsBorang(letter.isBorang);
    setEditCriterionIds(letter.criteria.map((c) => c.id));
    setEditErr(null);
    setEditOpen(true);
  };

  if (detailQuery.isPending) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        Memuat detail surat masuk...
      </div>
    );
  }

  if (detailQuery.isError || !letter) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p className="text-sm text-destructive">
          {detailQuery.error instanceof Error
            ? detailQuery.error.message
            : 'Surat masuk tidak ditemukan.'}
        </p>
        <Link to="/admin/letters" className="text-xs text-primary hover:underline">
          Kembali ke Daftar Persuratan
        </Link>
      </div>
    );
  }

  const statusInfo = incomingStatusMeta(letter.status);
  const prioInfo = priorityMeta(letter.priority);

  const handleMarkRead = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await markReadMutation.mutateAsync(dispositionNote.trim() || null);
      setDispositionNote('');
      setFeedback({ type: 'ok', text: 'Disposisi berhasil ditandai sudah dibaca dan diteruskan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menandai disposisi.',
      });
    }
  };

  const handleUploadScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanFile) return;
    setFeedback(null);
    try {
      await uploadScanMutation.mutateAsync(scanFile);
      setScanFile(null);
      setUploadScanOpen(false);
      setFeedback({
        type: 'ok',
        text: 'Scan PDF surat masuk berhasil diunggah dan distempel agenda.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah scan PDF.',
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
        senderName: editSender.trim(),
        externalLetterNumber: editExtNum.trim() || null,
        externalLetterDate: editExtDate || null,
        receivedDate: editReceivedDate,
        subject: editSubject.trim(),
        summary: editSummary.trim() || null,
        priority: editPriority,
        isBorang: editIsBorang,
        criterionIds: editIsBorang ? editCriterionIds : [],
      });
      setEditOpen(false);
      setFeedback({ type: 'ok', text: 'Data surat masuk berhasil diperbarui.' });
    } catch (err) {
      setEditErr(err instanceof Error ? err.message : 'Gagal memperbarui surat masuk.');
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
        text: err instanceof Error ? err.message : 'Gagal menghapus surat masuk.',
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Header */}
      <div className="space-y-2">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Link to="/admin/letters" className="hover:text-foreground">
            Surat Masuk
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
            {letter.permissions.canStream ? (
              <a
                href={getIncomingDownloadUrl(letter.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh PDF Berstempel</span>
              </a>
            ) : null}
            {letter.permissions.canUploadScan ? (
              <Button size="sm" variant="outline" onClick={() => setUploadScanOpen(true)}>
                <FileUp className="h-3.5 w-3.5" />
                <span>{letter.hasFile ? 'Ganti Scan PDF' : 'Unggah Scan PDF'}</span>
              </Button>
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

      {/* Action Panel: Giliran Disposisi Anda */}
      {letter.permissions.canMarkRead ? (
        <div className="space-y-3 rounded-lg border border-warning-border bg-warning-bg/40 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <CheckCircle2 className="h-4 w-4 text-warning-fg" />
            <span>Giliran Disposisi Anda (Tahap #{letter.currentStep})</span>
          </div>
          <form onSubmit={(e) => void handleMarkRead(e)} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="disp-note" className="text-xs">
                Catatan Disposisi / Arahan (Opsional)
              </Label>
              <textarea
                id="disp-note"
                rows={2}
                value={dispositionNote}
                onChange={(e) => setDispositionNote(e.target.value)}
                placeholder="Contoh: Mohon ditindaklanjuti oleh unit terkait paling lambat Jumat."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
              />
            </div>
            <Button type="submit" size="sm" disabled={markReadMutation.isPending}>
              {markReadMutation.isPending
                ? 'Memproses...'
                : 'Tandai Sudah Dibaca & Teruskan Disposisi'}
            </Button>
          </form>
        </div>
      ) : null}

      {/* Main 2-Column Layout: Identitas (Left) + Vertical Timeline (Right) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Rincian Identitas Surat Masuk Eksternal + Log Jejak Baca */}
        <Card className="lg:col-span-8">
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-foreground">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Rincian Identitas Surat Masuk Eksternal
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Data surat dari pihak eksternal beserta status pembubuhan stempel pojok kanan
                    atas.
                  </p>
                </div>
              </div>
              {letter.agendaNumber ? (
                <span className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono text-xs font-semibold text-primary">
                  {letter.agendaNumber}
                </span>
              ) : null}
            </div>

            <div>
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Perihal Surat
              </div>
              <div className="mt-1 text-sm font-semibold text-foreground">{letter.subject}</div>
            </div>

            {letter.summary ? (
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Ringkasan / Keterangan Singkat Humas
                </div>
                <div className="mt-1 rounded-md border border-border bg-muted/20 p-3 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                  {letter.summary}
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 border-t border-border pt-3 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Unit Tujuan Utama
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.unitName} ({letter.unitCode})
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Asal Surat / Instansi Pengirim
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.senderName}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Nomor & Tanggal Surat Pengirim
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.externalLetterNumber ?? '-'}
                  {letter.externalLetterDate ? ` • ${formatDateId(letter.externalLetterDate)}` : ''}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Tanggal Diterima Humas
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {formatDateId(letter.receivedDate)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Petugas Registrasi Humas
                </div>
                <div className="mt-1 text-xs font-semibold text-foreground">
                  {letter.registeredByName}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Sifat Surat
                </div>
                <div className="mt-1">
                  <StatusBadge label={prioInfo.label} tone={prioInfo.tone} />
                </div>
              </div>
            </div>

            {/* Log Jejak Baca & Catatan Disposisi Pejabat Penerima */}
            <div className="border-t border-border pt-3">
              <div className="mb-2 text-xs font-semibold text-foreground">
                Log Jejak Baca & Catatan Disposisi Pejabat Penerima
              </div>
              {letter.recipients.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Surat masuk ini dicatat tanpa alur disposisi berjenjang.
                </p>
              ) : (
                <ServerDataTable
                  caption="Log Jejak Baca dan Catatan Disposisi Pejabat Penerima"
                  columns={RECIPIENT_LOG_COLUMNS}
                  data={letter.recipients}
                  page={1}
                  limit={Math.max(10, letter.recipients.length)}
                  total={letter.recipients.length}
                />
              )}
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

        {/* Right: Vertical Timeline Distribusi & Status Baca */}
        <Card className="lg:col-span-4">
          <CardContent className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                  <Inbox className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Alur & Status Distribusi
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Progres disposisi hingga konfirmasi baca.
                  </p>
                </div>
              </div>
              <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
            </div>

            <div className="relative space-y-3 border-t border-border pt-4">
              {/* Step 0: Registrasi Humas */}
              <div className="relative flex gap-3">
                <div className="flex flex-col items-center">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-success-border bg-success-bg text-success">
                    <Check className="h-4 w-4" />
                  </div>
                  {letter.recipients.length > 0 ? (
                    <div className="mt-1 h-full w-px bg-success/40" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-success">
                      Registrasi Humas
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {formatDateTimeId(letter.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-foreground">
                    {letter.registeredByName}
                  </div>
                  <div className="text-[11px] text-muted-foreground">Stempel & Nomor Agenda</div>
                </div>
              </div>

              {letter.recipients.map((rec, idx) => {
                const isRead = rec.status === 'read';
                const isActive = rec.stepOrder === letter.currentStep && !isRead;
                const isLast = idx === letter.recipients.length - 1;
                return (
                  <div key={rec.id} className="relative flex gap-3">
                    <div className="flex flex-col items-center">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                          isRead
                            ? 'border-success-border bg-success-bg text-success'
                            : isActive
                              ? 'border-warning-border bg-warning-bg text-warning'
                              : 'border-border bg-muted text-muted-foreground'
                        }`}
                      >
                        {isRead ? <Check className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                      </div>
                      {!isLast ? (
                        <div
                          className={`mt-1 h-full w-px ${isRead ? 'bg-success/40' : 'bg-border'}`}
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1 rounded-lg border border-border bg-muted/20 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wide ${
                            isRead
                              ? 'text-success'
                              : isActive
                                ? 'text-warning'
                                : 'text-muted-foreground'
                          }`}
                        >
                          Penerima {rec.stepOrder} • {isRead ? 'Dibaca' : 'Belum Dibaca'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-foreground">
                        {rec.recipientName}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {rec.recipientPositionSnapshot ?? rec.recipientEmail}
                      </div>
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        {isRead
                          ? `Dibaca: ${formatDateTimeId(rec.readAt)}`
                          : rec.notifiedAt
                            ? `Dikirim: ${formatDateTimeId(rec.notifiedAt)}`
                            : 'Menunggu giliran'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Card 2: Berkas Fisik & Pratinjau Media Surat Masuk (Default Collapsed) */}
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-foreground">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Berkas Fisik & Pratinjau Media Surat Masuk
                </h2>
                <p className="text-xs text-muted-foreground">
                  Naskah scan surat dari instansi eksternal yang disimpan pada direktori privat
                  terenkripsi.
                </p>
              </div>
            </div>
            <StatusBadge
              label={
                letter.hasFile
                  ? 'Berstempel Pojok Kanan Atas & Barcode Aktif'
                  : 'Belum Ada Berkas PDF'
              }
              tone={letter.hasFile ? 'success' : 'warning'}
            />
          </div>

          {letter.permissions.canStream ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-destructive/10 text-destructive">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-foreground">
                      {letter.fileName ?? 'Scan Surat Masuk.pdf'}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-destructive">
                        PDF
                      </span>
                      {letter.agendaNumber ? (
                        <span className="font-mono">{letter.agendaNumber}</span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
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
                    href={getIncomingDownloadUrl(letter.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Berkas</span>
                  </a>
                </div>
              </div>

              {showPreview ? (
                <FilePreviewPanel
                  streamUrl={getIncomingStreamUrl(letter.id)}
                  downloadUrl={getIncomingDownloadUrl(letter.id)}
                  title={letter.subject}
                  fileName={letter.fileName}
                  heightClassName="h-[580px]"
                  onBlobUrlReady={setPdfBlobUrl}
                />
              ) : null}
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              Berkas scan PDF belum diunggah untuk surat masuk ini.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Card 4: Rantai Korespondensi & Riwayat Surat */}
      {letter.threadTimeline.length > 0 ? (
        <CorrespondenceTimeline
          items={letter.threadTimeline}
          currentType="incoming_letter"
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

      {/* Modal: Unggah Scan PDF Surat Masuk */}
      <FormDialog
        open={uploadScanOpen}
        onOpenChange={setUploadScanOpen}
        title={letter.hasFile ? 'Ganti Scan PDF Surat Masuk' : 'Unggah Scan PDF Surat Masuk'}
        description="Unggah hasil pindaian PDF surat masuk untuk dibubuhi stempel agenda otomatis."
        widthClassName="max-w-lg"
      >
        <form onSubmit={(e) => void handleUploadScan(e)} className="space-y-4">
          <FileUpload
            accept=".pdf,application/pdf"
            value={scanFile}
            onChange={setScanFile}
            compact
            label="Tarik scan PDF surat masuk ke sini atau klik untuk memilih"
          />
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" onClick={() => setUploadScanOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={!scanFile || uploadScanMutation.isPending}>
              {uploadScanMutation.isPending ? 'Mengunggah...' : 'Unggah & Stempel'}
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Modal: Ubah Data Surat Masuk (Admin) */}
      <FormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Ubah Data Surat Masuk"
        description="Perbarui metadata surat masuk dan pemetaan bukti borang akreditasi."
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
              <Label htmlFor="edit-in-unit">Unit Tujuan *</Label>
              <Select
                id="edit-in-unit"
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
              <Label htmlFor="edit-in-year">Tahun Akademik</Label>
              <Select
                id="edit-in-year"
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="edit-in-sender">Pengirim / Instansi *</Label>
              <Input
                id="edit-in-sender"
                value={editSender}
                onChange={(e) => setEditSender(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-in-prio">Sifat Surat *</Label>
              <Select
                id="edit-in-prio"
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as LetterPriority)}
              >
                <option value="biasa">Biasa</option>
                <option value="penting">Penting</option>
                <option value="segera">Segera</option>
                <option value="rahasia">Rahasia</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="edit-in-extnum">No. Surat Pengirim</Label>
              <Input
                id="edit-in-extnum"
                value={editExtNum}
                onChange={(e) => setEditExtNum(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-in-extdate">Tgl Surat Pengirim</Label>
              <DatePicker id="edit-in-extdate" value={editExtDate} onChange={setEditExtDate} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-in-recdate">Tgl Diterima *</Label>
              <DatePicker
                id="edit-in-recdate"
                value={editReceivedDate}
                onChange={setEditReceivedDate}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="edit-in-subject">Perihal Surat *</Label>
            <Input
              id="edit-in-subject"
              value={editSubject}
              onChange={(e) => setEditSubject(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="edit-in-summary">Ringkasan / Keterangan</Label>
            <textarea
              id="edit-in-summary"
              rows={3}
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
          </div>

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
        title="Pindahkan Surat Masuk ke Tempat Sampah"
        description={`Yakin ingin memindahkan surat masuk "${letter.subject}" ke Tempat Sampah? Surat masih dapat dipulihkan kembali dari tab Tempat Sampah. Surat yang masih memiliki balasan aktif tidak dapat dihapus.`}
        confirmLabel="Pindahkan ke Sampah"
        destructive
        isLoading={deleteMutation.isPending}
        onConfirm={() => handleDelete()}
      />
    </div>
  );
}
