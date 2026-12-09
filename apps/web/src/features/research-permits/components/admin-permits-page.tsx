import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import {
  RESEARCH_PERMIT_DELETE_PERMISSIONS,
  RESEARCH_PERMIT_MANAGE_PERMISSIONS,
  RESEARCH_PERMIT_PLACEHOLDERS,
  type ResearchPermitStatus,
} from '@dms/shared';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  QrCode,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DocxViewer } from '@/components/shared/docx-viewer';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { StatusBadge, type StatusTone } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useCurrentUserQuery } from '@/features/auth/api';
import { hasAnyClientPermission } from '@/lib/rbac';
import { buildCanonicalUrl } from '@/lib/seo';
import {
  getStudentPortalQrUrl,
  getUnitTemplateDownloadUrl,
  useAdminPermitsQuery,
  useBulkIssuePermitsMutation,
  useDeletePermitMutation,
  useDeleteUnitTemplateMutation,
  useIssueSinglePermitMutation,
  useRejectPermitMutation,
  useStudentPortalQrQuery,
  useUnitTemplatesQuery,
  useUploadUnitTemplateMutation,
} from '../api';

type AdminTab = 'requests' | 'templates';

function statusMeta(st: ResearchPermitStatus): { label: string; tone: StatusTone } {
  if (st === 'queued') return { label: 'Antrean Worker', tone: 'warning' };
  if (st === 'rejected') return { label: 'Ditolak', tone: 'danger' };
  return { label: 'Menunggu Humas', tone: 'info' };
}

export interface PermitsInitialSearch {
  status?: string;
}

export function AdminPermitsPage({ initialSearch }: { initialSearch?: PermitsInitialSearch }) {
  const meQuery = useCurrentUserQuery();
  const canManage = hasAnyClientPermission(meQuery.data, RESEARCH_PERMIT_MANAGE_PERMISSIONS);
  const canDelete = hasAnyClientPermission(meQuery.data, RESEARCH_PERMIT_DELETE_PERMISSIONS);

  const [activeTab, setActiveTab] = useState<AdminTab>('requests');

  // Queue tab state
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ResearchPermitStatus | ''>(
    initialSearch?.status === 'pending_humas' ||
      initialSearch?.status === 'queued' ||
      initialSearch?.status === 'rejected'
      ? initialSearch.status
      : '',
  );
  const [unitFilter, setUnitFilter] = useState('');
  // Template tab filters
  const [tplSearch, setTplSearch] = useState('');
  const [tplStatusFilter, setTplStatusFilter] = useState<'' | 'has_own' | 'missing'>('');
  const [tplTypeFilter, setTplTypeFilter] = useState<'' | 'fakultas' | 'prodi'>('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [requiresWet, setRequiresWet] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<{ id: number; code: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; code: string } | null>(null);
  const [portalQrOpen, setPortalQrOpen] = useState(false);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<{
    id: number;
    code: string;
    name: string;
    fileName: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
    outgoingLetterId?: number;
  } | null>(null);

  const permitsQuery = useAdminPermitsQuery({
    page,
    q: search.trim() || undefined,
    status: statusFilter || undefined,
    unitId: unitFilter ? Number(unitFilter) : undefined,
  });
  const templatesQuery = useUnitTemplatesQuery();
  const portalQrQuery = useStudentPortalQrQuery(portalQrOpen);

  const issueSingle = useIssueSinglePermitMutation();
  const bulkIssue = useBulkIssuePermitsMutation();
  const rejectPermit = useRejectPermitMutation();
  const deletePermit = useDeletePermitMutation();
  const uploadTemplate = useUploadUnitTemplateMutation();
  const deleteTemplate = useDeleteUnitTemplateMutation();

  const items = permitsQuery.data?.data ?? [];
  const meta = permitsQuery.data?.meta;
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const prodiUnits = useMemo(() => templates.filter((u) => u.type === 'prodi'), [templates]);

  const filteredTemplates = useMemo(() => {
    const term = tplSearch.trim().toLowerCase();
    return templates.filter((u) => {
      if (tplTypeFilter && u.type !== tplTypeFilter) return false;
      if (tplStatusFilter === 'has_own' && !u.hasOwnTemplate) return false;
      if (tplStatusFilter === 'missing' && u.hasOwnTemplate) return false;
      if (
        term &&
        !u.code.toLowerCase().includes(term) &&
        !u.name.toLowerCase().includes(term) &&
        !(u.ownTemplateName ?? '').toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [templates, tplSearch, tplStatusFilter, tplTypeFilter]);

  const pendingIdsOnPage = items.filter((i) => i.status === 'pending_humas').map((i) => i.id);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleIssueSingle = async (id: number, code: string) => {
    setFeedback(null);
    try {
      const res = await issueSingle.mutateAsync({
        id,
        input: { requiresWetSignature: requiresWet },
      });
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      if (res.mode === 'sync') {
        setFeedback({
          type: 'ok',
          text: `Surat izin penelitian ${code} berhasil diterbitkan dengan nomor ${res.letterNumber ?? '-'}.`,
          outgoingLetterId: res.outgoingLetterId,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Permohonan ${code} telah dikirim ke antrean worker BullMQ (Job #${res.jobId ?? '-'}).`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menerbitkan surat izin penelitian',
      });
    }
  };

  const handleBulkIssue = async () => {
    if (selectedIds.length === 0) return;
    setFeedback(null);
    try {
      const res = await bulkIssue.mutateAsync({
        ids: selectedIds,
        requiresWetSignature: requiresWet,
      });
      setSelectedIds([]);
      setFeedback({
        type: res.failed.length > 0 ? 'err' : 'ok',
        text: `Penerbitan massal selesai: ${res.issuedCount} terbit langsung, ${res.queuedCount} masuk antrean worker, ${res.failed.length} gagal.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses penerbitan massal',
      });
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setFeedback(null);
    try {
      await rejectPermit.mutateAsync({
        id: rejectTarget.id,
        rejectionReason: rejectReason.trim(),
      });
      setFeedback({
        type: 'ok',
        text: `Permohonan ${rejectTarget.code} telah ditolak.`,
      });
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menolak permohonan',
      });
    }
  };

  const handleUploadTemplate = async (unitId: number, unitCode: string, file: File) => {
    setFeedback(null);
    try {
      await uploadTemplate.mutateAsync({ unitId, file });
      setFeedback({
        type: 'ok',
        text: `Template .docx untuk unit ${unitCode} berhasil diperbarui.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah template .docx',
      });
    }
  };

  type PermitRow = (typeof items)[number];
  type TemplateRow = (typeof templates)[number];

  const [tplPage, setTplPage] = useState(1);
  const tplPageSize = 15;
  const pagedTemplates = useMemo(
    () => filteredTemplates.slice((tplPage - 1) * tplPageSize, tplPage * tplPageSize),
    [filteredTemplates, tplPage],
  );

  const permitColumns = useMemo<ColumnDef<DmsTableFeatures, PermitRow, unknown>[]>(
    () => [
      {
        id: 'select',
        header: () => (
          <input
            type="checkbox"
            aria-label="Pilih semua permohonan menunggu"
            checked={
              pendingIdsOnPage.length > 0 &&
              pendingIdsOnPage.every((id) => selectedIds.includes(id))
            }
            onChange={(e) => setSelectedIds(e.target.checked ? pendingIdsOnPage : [])}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            disabled={!canManage || row.original.status !== 'pending_humas'}
            checked={selectedIds.includes(row.original.id)}
            onChange={() => toggleSelect(row.original.id)}
          />
        ),
      },
      {
        accessorKey: 'requestCode',
        header: 'Kode & Mahasiswa',
        cell: ({ row }) => (
          <div>
            <div className="font-mono text-xs font-semibold text-primary">
              {row.original.requestCode}
            </div>
            <div className="text-xs font-semibold text-foreground">{row.original.studentName}</div>
            <div className="text-[11px] text-muted-foreground">
              NIM: {row.original.nim}
              {row.original.phone ? ` • ${row.original.phone}` : ''}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'unitCode',
        header: 'Prodi & Template',
        cell: ({ row }) => (
          <div>
            <div className="text-xs font-semibold text-foreground">
              [{row.original.unitCode}] {row.original.unitName}
            </div>
            <div className="mt-1">
              <StatusBadge
                label={
                  row.original.templateSource === 'prodi'
                    ? 'Template Prodi'
                    : row.original.templateSource === 'fakultas'
                      ? 'Fallback Fakultas'
                      : 'PDF Standar'
                }
                tone={row.original.templateSource === 'fallback_pdf' ? 'neutral' : 'info'}
              />
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'researchLocation',
        header: 'Lokasi & Judul',
        cell: ({ row }) => (
          <div className="max-w-xs">
            <div className="text-xs font-semibold text-foreground">
              {row.original.researchLocation}
            </div>
            <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
              {row.original.researchTitle}
            </div>
            {row.original.errorMessage ? (
              <div className="mt-1 rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] text-destructive">
                Error terakhir: {row.original.errorMessage}
              </div>
            ) : null}
            {row.original.rejectionReason ? (
              <div className="mt-1 text-[11px] text-destructive">
                Alasan tolak: {row.original.rejectionReason}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const st = statusMeta(row.original.status);
          return <StatusBadge label={st.label} tone={st.tone} />;
        },
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => (
          <TableRowActions
            className="w-full"
            actions={[
              {
                key: 'issue',
                label: 'Terbitkan',
                icon: CheckCircle2,
                tone: 'success',
                showLabel: true,
                hidden: !canManage || row.original.status === 'queued',
                disabled: issueSingle.isPending,
                onClick: () => void handleIssueSingle(row.original.id, row.original.requestCode),
              },
              {
                key: 'reject',
                label: `Tolak ${row.original.requestCode}`,
                icon: XCircle,
                tone: 'warning',
                hidden: !canManage || row.original.status !== 'pending_humas',
                onClick: () =>
                  setRejectTarget({ id: row.original.id, code: row.original.requestCode }),
              },
              {
                key: 'delete',
                label: `Hapus ${row.original.requestCode}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !canDelete,
                onClick: () =>
                  setDeleteTarget({ id: row.original.id, code: row.original.requestCode }),
              },
            ]}
          />
        ),
      },
    ],
    [canManage, canDelete, pendingIdsOnPage, selectedIds, issueSingle.isPending, requiresWet],
  );

  const templateColumns = useMemo<ColumnDef<DmsTableFeatures, TemplateRow, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Unit (Fakultas / Prodi)',
        cell: ({ row }) => {
          const u = row.original;
          return (
            <div>
              <div className="text-xs font-semibold text-foreground">
                {u.type === 'prodi' ? '└─ ' : ''}[{u.code}] {u.name}
              </div>
              <div className="text-[11px] uppercase text-muted-foreground">
                {u.type}
                {u.degreeLevel ? ` • ${u.degreeLevel}` : ''}
                {u.parentCode ? ` • Induk: ${u.parentCode}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'ownTemplateName',
        header: 'Template Sendiri',
        cell: ({ row }) =>
          row.original.hasOwnTemplate ? (
            <span className="text-xs font-medium text-foreground">
              {row.original.ownTemplateName}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Belum diunggah</span>
          ),
      },
      {
        accessorKey: 'effectiveSource',
        header: 'Template Efektif Saat Ini',
        cell: ({ row }) => {
          const u = row.original;
          return (
            <StatusBadge
              label={
                u.effectiveSource === 'prodi'
                  ? `Prodi (${u.effectiveTemplateName})`
                  : u.effectiveSource === 'fakultas'
                    ? `Fakultas (${u.effectiveTemplateName})`
                    : 'PDF Standar UNIVBI'
              }
              tone={u.effectiveSource === 'fallback_pdf' ? 'neutral' : 'success'}
            />
          );
        },
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Kelola Template (.docx)</span>,
        cell: ({ row }) => {
          const u = row.original;
          return (
            <TableRowActions
              className="w-full"
              prefix={
                canManage ? (
                  <FileUpload
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    maxSizeMB={10}
                    compact
                    className="w-52"
                    value={null}
                    onChange={(f) => {
                      if (f) void handleUploadTemplate(u.id, u.code, f);
                    }}
                    label={u.hasOwnTemplate ? 'Ganti template .docx' : 'Unggah template .docx'}
                    hint=".docx • Maks 10MB"
                  />
                ) : undefined
              }
              actions={[
                {
                  key: 'preview',
                  label: `Pratinjau template ${u.code}`,
                  icon: Eye,
                  tone: 'primary',
                  hidden: !u.hasOwnTemplate,
                  onClick: () =>
                    setPreviewTemplate({
                      id: u.id,
                      code: u.code,
                      name: u.name,
                      fileName: u.ownTemplateName ?? `template-${u.code}.docx`,
                    }),
                },
                {
                  key: 'download',
                  label: `Unduh template ${u.code}`,
                  icon: Download,
                  tone: 'success',
                  hidden: !u.hasOwnTemplate,
                  href: getUnitTemplateDownloadUrl(u.id),
                },
                {
                  key: 'delete',
                  label: `Hapus template ${u.code}`,
                  icon: Trash2,
                  tone: 'danger',
                  hidden: !canManage || !u.hasOwnTemplate,
                  onClick: () => void deleteTemplate.mutateAsync(u.id),
                },
              ]}
            />
          );
        },
      },
    ],
    [canManage, deleteTemplate],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Layanan Izin Penelitian Mahasiswa"
        description="Kelola antrean pengajuan izin penelitian publik (penerbitan tunggal & massal bersegmen {FAK}/{PRODI}) serta template .docx per Prodi/Fakultas."
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setCopiedPortalUrl(false);
                setPortalQrOpen(true);
              }}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Buka Portal Mahasiswa</span>
            </Button>
          </div>
        }
      />

      {/* Tab Switcher */}
      <SegmentedTabs<AdminTab>
        ariaLabel="Tab Izin Penelitian"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          {
            id: 'requests',
            label: 'Antrean Permohonan',
            icon: Send,
            badge: meta?.total ?? 0,
          },
          {
            id: 'templates',
            label: 'Template .docx Prodi & Fakultas',
            icon: FileText,
            badge: templates.length,
          },
        ]}
      />

      {feedback ? (
        <AutoAlert
          type={feedback.type === 'ok' ? 'success' : 'error'}
          message={feedback.text}
          action={
            feedback.outgoingLetterId ? (
              <Link
                to="/admin/letters/outgoing/$id"
                params={{ id: String(feedback.outgoingLetterId) }}
                className="font-semibold underline"
              >
                Lihat Surat Keluar →
              </Link>
            ) : undefined
          }
          onClose={() => setFeedback(null)}
        />
      ) : null}

      {activeTab === 'requests' ? (
        <div className="space-y-4">
          <TableFilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Cari kode IP, NIM, nama, lokasi, judul..."
            activeFilterCount={
              (search.trim() ? 1 : 0) + (statusFilter ? 1 : 0) + (unitFilter ? 1 : 0)
            }
            onReset={() => {
              setSearch('');
              setStatusFilter('');
              setUnitFilter('');
              setPage(1);
            }}
            resultSummary={meta ? `${meta.total} antrean` : undefined}
            filterModalTitle="Filter Antrean Izin Penelitian"
            filterModalDescription="Saring permohonan izin penelitian berdasarkan status antrean dan program studi."
            filterModalCount={(statusFilter ? 1 : 0) + (unitFilter ? 1 : 0)}
            filterModalWidthClassName="max-w-lg"
            onResetModalFilters={() => {
              setStatusFilter('');
              setUnitFilter('');
              setPage(1);
            }}
            filterModalContent={
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="filter-permit-status">Status Permohonan</Label>
                  <Select
                    id="filter-permit-status"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as ResearchPermitStatus | '');
                      setPage(1);
                    }}
                  >
                    <option value="">Semua Status</option>
                    <option value="pending_humas">Menunggu Humas</option>
                    <option value="queued">Antrean Worker</option>
                    <option value="rejected">Ditolak</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="filter-permit-unit">Program Studi</Label>
                  <Select
                    id="filter-permit-unit"
                    value={unitFilter}
                    onChange={(e) => {
                      setUnitFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Semua Prodi</option>
                    {prodiUnits.map((u) => (
                      <option key={u.id} value={String(u.id)}>
                        [{u.code}] {u.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            }
          />

          {canManage ? (
            <div className="flex flex-wrap items-center justify-end gap-3">
              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={requiresWet}
                  onChange={(e) => setRequiresWet(e.target.checked)}
                />
                <span>Tahan di TTD Basah</span>
              </label>
              <Button
                size="sm"
                disabled={selectedIds.length === 0 || bulkIssue.isPending}
                onClick={() => void handleBulkIssue()}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {bulkIssue.isPending
                    ? 'Menerbitkan...'
                    : `Terbitkan Massal (${selectedIds.length})`}
                </span>
              </Button>
            </div>
          ) : null}

          <FormDialog
            open={rejectTarget !== null}
            onOpenChange={(o) => {
              if (!o) {
                setRejectTarget(null);
                setRejectReason('');
              }
            }}
            title={rejectTarget ? `Tolak Permohonan ${rejectTarget.code}` : 'Tolak Permohonan'}
            widthClassName="max-w-lg"
          >
            <form onSubmit={(e) => void handleConfirmReject(e)} className="space-y-2">
              <Input
                placeholder="Masukkan alasan penolakan (minimal 5 karakter)..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                required
              />
              <div className="flex gap-2">
                <Button
                  type="submit"
                  size="sm"
                  variant="destructive"
                  disabled={rejectPermit.isPending}
                >
                  Konfirmasi Tolak
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRejectTarget(null);
                    setRejectReason('');
                  }}
                >
                  Batal
                </Button>
              </div>
            </form>
          </FormDialog>

          <ServerDataTable
            caption="Tabel Antrean Izin Penelitian"
            columns={permitColumns}
            data={items}
            page={meta?.page ?? page}
            limit={meta?.limit ?? 20}
            total={meta?.total ?? items.length}
            isLoading={permitsQuery.isPending}
            emptyMessage="Tidak ada permohonan dalam antrean. Surat yang sudah terbit tersimpan permanen di menu Surat Keluar."
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                Placeholder Variabel Template Microsoft Word (.docx)
              </CardTitle>
              <CardDescription className="text-xs">
                Gunakan placeholder berikut di dalam dokumen `.docx` Prodi atau Fakultas (fallback
                otomatis dari Prodi ke Fakultas induk).
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {RESEARCH_PERMIT_PLACEHOLDERS.map((key) => (
                <code
                  key={key}
                  className="rounded border border-border bg-muted px-2 py-0.5 font-mono text-[11px]"
                >
                  {`{${key}}`}
                </code>
              ))}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <TableFilterBar
              searchValue={tplSearch}
              onSearchChange={(val) => {
                setTplSearch(val);
                setTplPage(1);
              }}
              searchPlaceholder="Cari kode/nama fakultas, prodi, atau file template..."
              activeFilterCount={
                (tplSearch.trim() ? 1 : 0) + (tplTypeFilter ? 1 : 0) + (tplStatusFilter ? 1 : 0)
              }
              onReset={() => {
                setTplSearch('');
                setTplTypeFilter('');
                setTplStatusFilter('');
                setTplPage(1);
              }}
              resultSummary={`${filteredTemplates.length} dari ${templates.length} unit`}
              filterModalTitle="Filter Template Izin Penelitian"
              filterModalDescription="Saring unit berdasarkan jenis unit dan ketersediaan berkas template .docx."
              filterModalCount={(tplTypeFilter ? 1 : 0) + (tplStatusFilter ? 1 : 0)}
              filterModalWidthClassName="max-w-lg"
              onResetModalFilters={() => {
                setTplTypeFilter('');
                setTplStatusFilter('');
                setTplPage(1);
              }}
              filterModalContent={
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-tpl-type">Tipe Unit</Label>
                    <Select
                      id="filter-tpl-type"
                      value={tplTypeFilter}
                      onChange={(e) => {
                        setTplTypeFilter(e.target.value as '' | 'fakultas' | 'prodi');
                        setTplPage(1);
                      }}
                    >
                      <option value="">Semua Tipe</option>
                      <option value="fakultas">Fakultas</option>
                      <option value="prodi">Program Studi</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-tpl-status">Status Template</Label>
                    <Select
                      id="filter-tpl-status"
                      value={tplStatusFilter}
                      onChange={(e) => {
                        setTplStatusFilter(e.target.value as '' | 'has_own' | 'missing');
                        setTplPage(1);
                      }}
                    >
                      <option value="">Semua Status</option>
                      <option value="has_own">Sudah Unggah .docx</option>
                      <option value="missing">Belum Ada Template</option>
                    </Select>
                  </div>
                </div>
              }
            />

            <ServerDataTable
              caption="Tabel Template Izin Penelitian"
              columns={templateColumns}
              data={pagedTemplates}
              page={tplPage}
              limit={tplPageSize}
              total={filteredTemplates.length}
              isLoading={templatesQuery.isPending}
              emptyMessage="Tidak ada unit template yang sesuai filter."
              onPageChange={setTplPage}
            />
          </div>
        </div>
      )}

      <FormDialog
        open={portalQrOpen}
        onOpenChange={(open) => {
          setPortalQrOpen(open);
          if (!open) setCopiedPortalUrl(false);
        }}
        title="QR Code Portal Izin Penelitian Mahasiswa"
        description="Bagikan QR Code atau tautan di bawah ini kepada mahasiswa untuk mengakses formulir pengajuan izin penelitian."
        widthClassName="max-w-md"
      >
        {(() => {
          const studentPortalUrl =
            portalQrQuery.data?.portalUrl ??
            buildCanonicalUrl('/izin-penelitian') ??
            '/izin-penelitian';
          const qrSrc = portalQrQuery.data?.dataUrl;
          const qrDownloadHref = qrSrc ?? getStudentPortalQrUrl(true);

          return (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-muted/30 p-5">
                {portalQrQuery.isPending ? (
                  <div className="flex h-60 w-60 items-center justify-center rounded-xl border border-border bg-white text-xs text-muted-foreground">
                    Menyiapkan QR Code...
                  </div>
                ) : portalQrQuery.isError || !qrSrc ? (
                  <div className="flex h-60 w-60 flex-col items-center justify-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-center text-xs text-destructive">
                    <span>
                      {portalQrQuery.error instanceof Error
                        ? portalQrQuery.error.message
                        : 'Gagal memuat QR Code.'}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void portalQrQuery.refetch()}
                    >
                      Coba Lagi
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-white p-3 shadow-xs">
                    <img
                      src={qrSrc}
                      alt="QR Code Portal Izin Penelitian Mahasiswa"
                      className="h-56 w-56 object-contain"
                    />
                  </div>
                )}
                <p className="mt-2.5 text-center text-[11px] text-muted-foreground">
                  Pindai menggunakan kamera ponsel untuk membuka formulir pengajuan.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="student-portal-url">URL Portal Izin Penelitian Mahasiswa</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="student-portal-url"
                    readOnly
                    value={studentPortalUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      void navigator.clipboard.writeText(studentPortalUrl).then(() => {
                        setCopiedPortalUrl(true);
                        window.setTimeout(() => setCopiedPortalUrl(false), 2000);
                      });
                    }}
                  >
                    {copiedPortalUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-success-fg" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <a
                  href={studentPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Buka Tautan</span>
                </a>
                <a
                  href={qrDownloadHref}
                  download="qr-portal-izin-penelitian.png"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh QR (PNG)</span>
                </a>
              </div>
            </div>
          );
        })()}
      </FormDialog>

      <FormDialog
        open={previewTemplate !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewTemplate(null);
        }}
        title={
          previewTemplate
            ? `Pratinjau Template Izin Penelitian — [${previewTemplate.code}] ${previewTemplate.name}`
            : 'Pratinjau Template (.docx)'
        }
        description="Pratinjau visual berkas template Microsoft Word (.docx) langsung di browser."
        widthClassName="max-w-5xl"
      >
        {previewTemplate ? (
          <DocxViewer
            streamUrl={getUnitTemplateDownloadUrl(previewTemplate.id)}
            fileName={previewTemplate.fileName}
            maxHeightClassName="max-h-[70vh]"
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Hapus Antrean ${deleteTarget?.code ?? ''}?`}
        description="Baris permohonan pada antrean staging akan dihapus permanen."
        confirmLabel="Hapus"
        destructive
        isLoading={deletePermit.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deletePermit.mutateAsync(deleteTarget.id);
            setFeedback({ type: 'ok', text: `Antrean ${deleteTarget.code} dihapus.` });
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
