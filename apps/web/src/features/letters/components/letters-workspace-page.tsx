import { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  Hash,
  MailCheck,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  PERMISSIONS,
  toRomanMonth,
  type IncomingLetterStatus,
  type LetterPriority,
  type OutgoingLetterStatus,
} from '@dms/shared';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { StatusBadge } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  useAcademicYearsQuery,
  useAccreditationCriteriaQuery,
  useUnitsQuery,
} from '@/features/master/api';
import {
  useCreateIncomingMutation,
  useCreateOutgoingMutation,
  useDeleteIncomingMutation,
  useDeleteOutgoingMutation,
  useForceDeleteIncomingMutation,
  useForceDeleteOutgoingMutation,
  useIncomingLettersQuery,
  useOutgoingLettersQuery,
  usePreviewOutgoingNumberQuery,
  useQuickTakeNumberMutation,
  useRecipientCandidatesQuery,
  useRestoreIncomingMutation,
  useRestoreOutgoingMutation,
} from '../api';
import { incomingStatusMeta, outgoingStatusMeta, priorityMeta } from '../status-helpers';
import { CorrespondencePicker, type SelectedCorrespondenceLink } from './correspondence-picker';

const OPTIONAL_OUTGOING_WORD_PLACEHOLDERS = [
  { code: '{TANGGAL_SAH}', label: 'Tanggal Surat' },
  { code: '{VERIFY_URL}', label: 'Tautan Detail Surat' },
] as const;

function buildOutgoingWordNumberPreview(unitCode: string, letterDate: string): string {
  const parsed = letterDate ? new Date(`${letterDate}T00:00:00`) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = String(safeDate.getFullYear());
  const romanMonth = toRomanMonth(safeDate.getMonth() + 1);
  return `XXX/UNIVBI.${unitCode}/SKL/${romanMonth}/${year}`;
}

type ActiveTab = 'incoming' | 'outgoing' | 'trash';
type TrashLetterKind = 'incoming' | 'outgoing';

interface RecipientRowDraft {
  recipientUserId: string;
  instructionNote: string;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatShortDateId(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export interface LettersInitialSearch {
  tab?: ActiveTab;
  status?: string;
  myTurn?: boolean;
  missingFile?: boolean;
}

export function LettersWorkspacePage({ initialSearch }: { initialSearch?: LettersInitialSearch }) {
  const navigate = useNavigate();
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;

  const isSuperAdmin = Boolean(user?.roles.includes('super_admin'));
  const canManageCentral =
    isSuperAdmin || Boolean(user?.permissions.includes(PERMISSIONS.LETTER_MANAGE_CENTRAL));
  const hasGlobalScope =
    canManageCentral || Boolean(user?.permissions.includes(PERMISSIONS.DOCUMENT_SCOPE_GLOBAL));
  const canCreateIncoming =
    canManageCentral || Boolean(user?.permissions.includes('create:incoming_letter'));
  const canCreateOutgoing =
    canManageCentral || Boolean(user?.permissions.includes('create:outgoing_letter'));
  const canViewIncoming =
    isSuperAdmin || canManageCentral || Boolean(user?.permissions.includes('view:incoming_letter'));
  const canDeleteIncoming =
    isSuperAdmin || Boolean(user?.permissions.includes('delete:incoming_letter'));
  const canRestoreIncoming =
    isSuperAdmin || Boolean(user?.permissions.includes('restore:incoming_letter'));
  const canForceDeleteIncoming =
    isSuperAdmin || Boolean(user?.permissions.includes('force_delete:incoming_letter'));
  const canViewOutgoing =
    isSuperAdmin || canManageCentral || Boolean(user?.permissions.includes('view:outgoing_letter'));
  const canDeleteOutgoing =
    isSuperAdmin || Boolean(user?.permissions.includes('delete:outgoing_letter'));
  const canRestoreOutgoing =
    isSuperAdmin || Boolean(user?.permissions.includes('restore:outgoing_letter'));
  const canForceDeleteOutgoing =
    isSuperAdmin || Boolean(user?.permissions.includes('force_delete:outgoing_letter'));

  const deleteIncomingMutation = useDeleteIncomingMutation();
  const deleteOutgoingMutation = useDeleteOutgoingMutation();
  const restoreIncomingMutation = useRestoreIncomingMutation();
  const forceDeleteIncomingMutation = useForceDeleteIncomingMutation();
  const restoreOutgoingMutation = useRestoreOutgoingMutation();
  const forceDeleteOutgoingMutation = useForceDeleteOutgoingMutation();

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'incoming' | 'outgoing';
    mode: 'soft' | 'force';
    id: number;
    subject: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialSearch?.tab ?? 'incoming');
  const [trashKind, setTrashKind] = useState<TrashLetterKind>('incoming');
  const [trashInPage, setTrashInPage] = useState(1);
  const [trashOutPage, setTrashOutPage] = useState(1);
  const [trashSearch, setTrashSearch] = useState('');

  // Incoming filters
  const [inPage, setInPage] = useState(1);
  const [inSearch, setInSearch] = useState('');
  const [inStatus, setInStatus] = useState<IncomingLetterStatus | ''>(
    initialSearch?.tab !== 'outgoing' &&
      (initialSearch?.status === 'in_progress' || initialSearch?.status === 'completed')
      ? initialSearch.status
      : '',
  );
  const [inPriority, setInPriority] = useState<LetterPriority | ''>('');
  const [inUnitId, setInUnitId] = useState('');
  const [inAcademicYearId, setInAcademicYearId] = useState('');
  const [inIsBorang, setInIsBorang] = useState<'' | 'true' | 'false'>('');
  const [inHasThread, setInHasThread] = useState<'' | 'true' | 'false'>('');
  const [inHasFile, setInHasFile] = useState<'' | 'true' | 'false'>(
    initialSearch?.tab !== 'outgoing' && Boolean(initialSearch?.missingFile) ? 'false' : '',
  );
  const [inDateFrom, setInDateFrom] = useState('');
  const [inDateTo, setInDateTo] = useState('');
  const [inMyTurn, setInMyTurn] = useState(Boolean(initialSearch?.myTurn));
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Outgoing filters
  const [outPage, setOutPage] = useState(1);
  const [outSearch, setOutSearch] = useState('');
  const [outStatus, setOutStatus] = useState<OutgoingLetterStatus | ''>(
    initialSearch?.tab === 'outgoing' && initialSearch?.status
      ? (initialSearch.status as OutgoingLetterStatus)
      : '',
  );
  const [outUnitId, setOutUnitId] = useState('');
  const [outAcademicYearId, setOutAcademicYearId] = useState('');
  const [outIsBorang, setOutIsBorang] = useState<'' | 'true' | 'false'>('');
  const [outHasThread, setOutHasThread] = useState<'' | 'true' | 'false'>('');
  const [outHasFile, setOutHasFile] = useState<'' | 'true' | 'false'>(
    initialSearch?.tab === 'outgoing' && Boolean(initialSearch?.missingFile) ? 'false' : '',
  );
  const [outRequiresWetSignature, setOutRequiresWetSignature] = useState<'' | 'true' | 'false'>('');
  const [outDateFrom, setOutDateFrom] = useState('');
  const [outDateTo, setOutDateTo] = useState('');

  // Modals
  const [showIncomingModal, setShowIncomingModal] = useState(false);
  const [showOutgoingModal, setShowOutgoingModal] = useState(false);
  const [showQuickNumberModal, setShowQuickNumberModal] = useState(false);

  const incomingQuery = useIncomingLettersQuery({
    page: inPage,
    q: inSearch.trim() || undefined,
    status: inStatus || undefined,
    priority: inPriority || undefined,
    unitId: inUnitId ? Number(inUnitId) : undefined,
    academicYearId: inAcademicYearId ? Number(inAcademicYearId) : undefined,
    isBorang: inIsBorang === '' ? undefined : inIsBorang === 'true',
    hasThread: inHasThread === '' ? undefined : inHasThread === 'true',
    hasFile: inHasFile === '' ? undefined : inHasFile === 'true',
    dateFrom: inDateFrom || undefined,
    dateTo: inDateTo || undefined,
    myTurn: inMyTurn || undefined,
  });

  const outgoingQuery = useOutgoingLettersQuery({
    page: outPage,
    q: outSearch.trim() || undefined,
    status: outStatus || undefined,
    unitId: outUnitId ? Number(outUnitId) : undefined,
    academicYearId: outAcademicYearId ? Number(outAcademicYearId) : undefined,
    isBorang: outIsBorang === '' ? undefined : outIsBorang === 'true',
    hasThread: outHasThread === '' ? undefined : outHasThread === 'true',
    hasFile: outHasFile === '' ? undefined : outHasFile === 'true',
    requiresWetSignature:
      outRequiresWetSignature === '' ? undefined : outRequiresWetSignature === 'true',
    dateFrom: outDateFrom || undefined,
    dateTo: outDateTo || undefined,
  });

  const trashedIncomingQuery = useIncomingLettersQuery({
    page: trashInPage,
    q:
      activeTab === 'trash' && trashKind === 'incoming'
        ? trashSearch.trim() || undefined
        : undefined,
    trashed: true,
  });

  const trashedOutgoingQuery = useOutgoingLettersQuery({
    page: trashOutPage,
    q:
      activeTab === 'trash' && trashKind === 'outgoing'
        ? trashSearch.trim() || undefined
        : undefined,
    trashed: true,
  });

  const unitsQuery = useUnitsQuery();
  const yearsQuery = useAcademicYearsQuery();
  const candidatesQuery = useRecipientCandidatesQuery(showIncomingModal);

  const units = unitsQuery.data ?? [];
  const years = yearsQuery.data ?? [];
  const candidates = candidatesQuery.data ?? [];

  const accessibleUnits = (() => {
    if (hasGlobalScope) return units;
    const myUnit = user?.unit;
    if (!myUnit) return [];
    const myPath = myUnit.materializedPath;
    return units.filter(
      (u) =>
        u.id === myUnit.id ||
        (myPath && u.materializedPath && u.materializedPath.startsWith(myPath)),
    );
  })();

  const inModalFilterCount =
    (inUnitId ? 1 : 0) +
    (inStatus ? 1 : 0) +
    (inPriority ? 1 : 0) +
    (inAcademicYearId ? 1 : 0) +
    (inIsBorang ? 1 : 0) +
    (inHasThread ? 1 : 0) +
    (inHasFile ? 1 : 0) +
    (inDateFrom ? 1 : 0) +
    (inDateTo ? 1 : 0) +
    (inMyTurn ? 1 : 0);

  const outModalFilterCount =
    (outUnitId ? 1 : 0) +
    (outStatus ? 1 : 0) +
    (outAcademicYearId ? 1 : 0) +
    (outIsBorang ? 1 : 0) +
    (outHasThread ? 1 : 0) +
    (outHasFile ? 1 : 0) +
    (outRequiresWetSignature ? 1 : 0) +
    (outDateFrom ? 1 : 0) +
    (outDateTo ? 1 : 0);

  const resetIncomingFilters = () => {
    setInSearch('');
    setInStatus('');
    setInPriority('');
    setInUnitId('');
    setInAcademicYearId('');
    setInIsBorang('');
    setInHasThread('');
    setInHasFile('');
    setInDateFrom('');
    setInDateTo('');
    setInMyTurn(false);
    setInPage(1);
  };

  const resetOutgoingFilters = () => {
    setOutSearch('');
    setOutStatus('');
    setOutUnitId('');
    setOutAcademicYearId('');
    setOutIsBorang('');
    setOutHasThread('');
    setOutHasFile('');
    setOutRequiresWetSignature('');
    setOutDateFrom('');
    setOutDateTo('');
    setOutPage(1);
  };

  type IncomingRow = NonNullable<typeof incomingQuery.data>['data'][number];
  type OutgoingRow = NonNullable<typeof outgoingQuery.data>['data'][number];

  const incomingRows = incomingQuery.data?.data ?? [];
  const outgoingRows = outgoingQuery.data?.data ?? [];
  const incomingMeta = incomingQuery.data?.meta;
  const outgoingMeta = outgoingQuery.data?.meta;
  const trashedIncomingRows = trashedIncomingQuery.data?.data ?? [];
  const trashedOutgoingRows = trashedOutgoingQuery.data?.data ?? [];
  const trashedIncomingMeta = trashedIncomingQuery.data?.meta;
  const trashedOutgoingMeta = trashedOutgoingQuery.data?.meta;
  const totalTrashedCount = (trashedIncomingMeta?.total ?? 0) + (trashedOutgoingMeta?.total ?? 0);

  const handleRestoreLetter = async (kind: TrashLetterKind, id: number, subject: string) => {
    try {
      if (kind === 'incoming') {
        await restoreIncomingMutation.mutateAsync(id);
        setFeedback({
          type: 'success',
          text: `Surat masuk "${subject}" berhasil dipulihkan dari Tempat Sampah.`,
        });
      } else {
        await restoreOutgoingMutation.mutateAsync(id);
        setFeedback({
          type: 'success',
          text: `Surat keluar "${subject}" berhasil dipulihkan dari Tempat Sampah.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memulihkan surat dari Tempat Sampah.',
      });
    }
  };

  const incomingColumns = useMemo<ColumnDef<DmsTableFeatures, IncomingRow, unknown>[]>(
    () => [
      {
        id: 'rowNumber',
        header: 'No.',
        cell: ({ row }) => (
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {((incomingMeta?.page ?? 1) - 1) * (incomingMeta?.limit ?? 20) + row.index + 1}
          </span>
        ),
      },
      {
        accessorKey: 'agendaNumber',
        header: 'Nomor Agenda Humas',
        cell: ({ row }) => (
          <div className="max-w-[180px] space-y-0.5">
            <div
              className="truncate font-mono text-xs font-semibold text-foreground"
              title={row.original.agendaNumber ?? `#${row.original.id}`}
            >
              {row.original.agendaNumber ?? `#${row.original.id}`}
            </div>
            <div className="whitespace-nowrap text-[11px] text-muted-foreground">
              Diterima: {formatShortDateId(row.original.receivedDate)}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'senderName',
        header: 'Asal Surat / Pengirim',
        cell: ({ row }) => (
          <div className="max-w-[200px] space-y-0.5">
            <div
              className="truncate text-xs font-semibold text-foreground"
              title={row.original.senderName}
            >
              {row.original.senderName}
            </div>
            <div
              className="truncate text-[11px] text-muted-foreground"
              title={row.original.externalLetterNumber ?? '-'}
            >
              No: {row.original.externalLetterNumber ?? '-'}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'subject',
        header: 'Perihal Surat',
        cell: ({ row }) => (
          <div className="max-w-[240px] space-y-0.5">
            <Link
              to="/admin/letters/incoming/$id"
              params={{ id: String(row.original.id) }}
              className="block truncate text-xs font-semibold text-foreground hover:text-primary hover:underline"
              title={row.original.subject}
            >
              {row.original.subject}
            </Link>
            <div
              className="truncate text-[11px] text-muted-foreground"
              title={row.original.unitName}
            >
              Tujuan: {row.original.unitName}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'priority',
        header: 'Sifat',
        cell: ({ row }) => {
          const pr = priorityMeta(row.original.priority);
          return <StatusBadge label={pr.label} tone={pr.tone} />;
        },
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const st = incomingStatusMeta(row.original.status);
          return (
            <div className="space-y-0.5">
              <StatusBadge label={st.label} tone={st.tone} />
              {row.original.status === 'in_progress' && row.original.totalSteps > 0 ? (
                <div className="whitespace-nowrap text-[10px] text-muted-foreground">
                  Tahap {row.original.currentStep}/{row.original.totalSteps}
                </div>
              ) : null}
            </div>
          );
        },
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
        accessorKey: 'threadUuid',
        header: 'Rantai',
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.threadUuid ? 'Berantai' : 'Mandiri'}
            tone={row.original.threadUuid ? 'info' : 'neutral'}
          />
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
                key: 'view',
                label: `Lihat detail ${row.original.subject}`,
                icon: Eye,
                tone: 'primary',
                hidden: !canViewIncoming,
                to: '/admin/letters/incoming/$id',
                params: { id: String(row.original.id) },
              },
              {
                key: 'delete',
                label: `Hapus surat masuk ${row.original.subject}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !canDeleteIncoming,
                onClick: () =>
                  setDeleteTarget({
                    kind: 'incoming',
                    mode: 'soft',
                    id: row.original.id,
                    subject: row.original.subject,
                  }),
              },
            ]}
          />
        ),
      },
    ],
    [incomingMeta?.page, incomingMeta?.limit, canViewIncoming, canDeleteIncoming],
  );

  const outgoingColumns = useMemo<ColumnDef<DmsTableFeatures, OutgoingRow, unknown>[]>(
    () => [
      {
        id: 'rowNumber',
        header: 'No.',
        cell: ({ row }) => (
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {((outgoingMeta?.page ?? 1) - 1) * (outgoingMeta?.limit ?? 20) + row.index + 1}
          </span>
        ),
      },
      {
        accessorKey: 'letterNumber',
        header: 'Nomor Surat Keluar',
        cell: ({ row }) => (
          <div className="max-w-[210px] space-y-0.5">
            <div
              className="truncate font-mono text-xs font-semibold text-foreground"
              title={row.original.letterNumber ?? 'Belum bernomor'}
            >
              {row.original.letterNumber ?? 'Belum bernomor'}
            </div>
            <div className="whitespace-nowrap text-[11px] text-muted-foreground">
              Tanggal: {formatShortDateId(row.original.letterDate)}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'subject',
        header: 'Perihal & Tujuan Surat',
        cell: ({ row }) => (
          <div className="max-w-[240px] space-y-0.5">
            <Link
              to="/admin/letters/outgoing/$id"
              params={{ id: String(row.original.id) }}
              className="block truncate text-xs font-semibold text-foreground hover:text-primary hover:underline"
              title={row.original.subject}
            >
              {row.original.subject}
            </Link>
            <div
              className="truncate text-[11px] text-muted-foreground"
              title={row.original.destinationOrganization}
            >
              Tujuan: {row.original.destinationOrganization}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'unitName',
        header: 'Unit Pengaju',
        cell: ({ row }) => (
          <div className="max-w-[200px] space-y-0.5">
            <div
              className="truncate text-xs font-semibold text-foreground"
              title={row.original.unitName}
            >
              {row.original.unitName}
            </div>
            <div className="whitespace-nowrap text-[11px] text-muted-foreground">
              Kode: {row.original.unitCode}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const st = outgoingStatusMeta(row.original.status);
          return <StatusBadge label={st.label} tone={st.tone} />;
        },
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
        accessorKey: 'threadUuid',
        header: 'Rantai',
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.threadUuid ? 'Berantai' : 'Mandiri'}
            tone={row.original.threadUuid ? 'info' : 'neutral'}
          />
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
                key: 'view',
                label: `Lihat detail ${row.original.subject}`,
                icon: Eye,
                tone: 'primary',
                hidden: !canViewOutgoing,
                to: '/admin/letters/outgoing/$id',
                params: { id: String(row.original.id) },
              },
              {
                key: 'delete',
                label: `Hapus surat keluar ${row.original.subject}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !canDeleteOutgoing,
                onClick: () =>
                  setDeleteTarget({
                    kind: 'outgoing',
                    mode: 'soft',
                    id: row.original.id,
                    subject: row.original.subject,
                  }),
              },
            ]}
          />
        ),
      },
    ],
    [outgoingMeta?.page, outgoingMeta?.limit, canViewOutgoing, canDeleteOutgoing],
  );

  const trashedIncomingColumns = useMemo<ColumnDef<DmsTableFeatures, IncomingRow, unknown>[]>(
    () => [
      {
        id: 'rowNumber',
        header: 'No.',
        cell: ({ row }) => (
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {((trashedIncomingMeta?.page ?? 1) - 1) * (trashedIncomingMeta?.limit ?? 20) +
              row.index +
              1}
          </span>
        ),
      },
      {
        accessorKey: 'agendaNumber',
        header: 'Nomor Agenda & Dihapus',
        cell: ({ row }) => (
          <div className="max-w-[190px] space-y-0.5">
            <div
              className="truncate font-mono text-xs font-semibold text-foreground"
              title={row.original.agendaNumber ?? `#${row.original.id}`}
            >
              {row.original.agendaNumber ?? `#${row.original.id}`}
            </div>
            <div className="whitespace-nowrap text-[11px] text-destructive-fg">
              Dihapus: {formatShortDateId(row.original.deletedAt)}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'senderName',
        header: 'Asal Surat / Pengirim',
        cell: ({ row }) => (
          <div className="max-w-[200px] space-y-0.5">
            <div className="truncate text-xs font-semibold text-foreground">
              {row.original.senderName}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              No: {row.original.externalLetterNumber ?? '-'}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'subject',
        header: 'Perihal & Unit Tujuan',
        cell: ({ row }) => (
          <div className="max-w-[260px] space-y-0.5">
            <div
              className="truncate text-xs font-semibold text-foreground"
              title={row.original.subject}
            >
              {row.original.subject}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              Tujuan: {row.original.unitName}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status Terakhir',
        cell: ({ row }) => {
          const st = incomingStatusMeta(row.original.status);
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
                key: 'restore',
                label: 'Pulihkan',
                icon: RotateCcw,
                tone: 'success',
                showLabel: true,
                hidden: !canRestoreIncoming,
                onClick: () =>
                  void handleRestoreLetter('incoming', row.original.id, row.original.subject),
              },
              {
                key: 'force-delete',
                label: 'Hapus permanen',
                icon: Trash2,
                tone: 'danger',
                hidden: !canForceDeleteIncoming,
                onClick: () =>
                  setDeleteTarget({
                    kind: 'incoming',
                    mode: 'force',
                    id: row.original.id,
                    subject: row.original.subject,
                  }),
              },
            ]}
          />
        ),
      },
    ],
    [
      trashedIncomingMeta?.page,
      trashedIncomingMeta?.limit,
      canRestoreIncoming,
      canForceDeleteIncoming,
    ],
  );

  const trashedOutgoingColumns = useMemo<ColumnDef<DmsTableFeatures, OutgoingRow, unknown>[]>(
    () => [
      {
        id: 'rowNumber',
        header: 'No.',
        cell: ({ row }) => (
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {((trashedOutgoingMeta?.page ?? 1) - 1) * (trashedOutgoingMeta?.limit ?? 20) +
              row.index +
              1}
          </span>
        ),
      },
      {
        accessorKey: 'letterNumber',
        header: 'Nomor Surat & Dihapus',
        cell: ({ row }) => (
          <div className="max-w-[210px] space-y-0.5">
            <div
              className="truncate font-mono text-xs font-semibold text-foreground"
              title={row.original.letterNumber ?? 'Belum bernomor'}
            >
              {row.original.letterNumber ?? 'Belum bernomor'}
            </div>
            <div className="whitespace-nowrap text-[11px] text-destructive-fg">
              Dihapus: {formatShortDateId(row.original.deletedAt)}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'subject',
        header: 'Perihal & Tujuan Surat',
        cell: ({ row }) => (
          <div className="max-w-[260px] space-y-0.5">
            <div
              className="truncate text-xs font-semibold text-foreground"
              title={row.original.subject}
            >
              {row.original.subject}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              Tujuan: {row.original.destinationOrganization}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'unitName',
        header: 'Unit Pengaju',
        cell: ({ row }) => (
          <div className="max-w-[200px] space-y-0.5">
            <div className="truncate text-xs font-semibold text-foreground">
              {row.original.unitName}
            </div>
            <div className="whitespace-nowrap text-[11px] text-muted-foreground">
              Kode: {row.original.unitCode}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status Terakhir',
        cell: ({ row }) => {
          const st = outgoingStatusMeta(row.original.status);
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
                key: 'restore',
                label: 'Pulihkan',
                icon: RotateCcw,
                tone: 'success',
                showLabel: true,
                hidden: !canRestoreOutgoing,
                onClick: () =>
                  void handleRestoreLetter('outgoing', row.original.id, row.original.subject),
              },
              {
                key: 'force-delete',
                label: 'Hapus permanen',
                icon: Trash2,
                tone: 'danger',
                hidden: !canForceDeleteOutgoing,
                onClick: () =>
                  setDeleteTarget({
                    kind: 'outgoing',
                    mode: 'force',
                    id: row.original.id,
                    subject: row.original.subject,
                  }),
              },
            ]}
          />
        ),
      },
    ],
    [
      trashedOutgoingMeta?.page,
      trashedOutgoingMeta?.limit,
      canRestoreOutgoing,
      canForceDeleteOutgoing,
    ],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tata Persuratan & Rantai Korespondensi"
        description="Registrasi surat masuk disposisi berjenjang (1–6 tahap), surat keluar dengan antrean Humas / TTD basah, dan pelacakan rantai korespondensi dua arah."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageCentral ? (
              <Button variant="outline" size="sm" onClick={() => setShowQuickNumberModal(true)}>
                <Hash className="h-4 w-4" />
                <span>Ambil Nomor (Fisik)</span>
              </Button>
            ) : null}
            {canCreateIncoming ? (
              <Button variant="outline" size="sm" onClick={() => setShowIncomingModal(true)}>
                <ArrowDownLeft className="h-4 w-4" />
                <span>Registrasi Surat Masuk</span>
              </Button>
            ) : null}
            {canCreateOutgoing ? (
              <Button size="sm" onClick={() => setShowOutgoingModal(true)}>
                <ArrowUpRight className="h-4 w-4" />
                <span>Ajukan Surat Keluar</span>
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Tab Switcher */}
      <SegmentedTabs<ActiveTab>
        ariaLabel="Tab Tata Persuratan"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          {
            id: 'incoming',
            label: 'Surat Masuk',
            icon: ArrowDownLeft,
            badge: incomingQuery.data?.meta?.total ?? 0,
          },
          {
            id: 'outgoing',
            label: 'Surat Keluar',
            icon: ArrowUpRight,
            badge: outgoingQuery.data?.meta?.total ?? 0,
          },
          {
            id: 'trash',
            label: 'Tempat Sampah',
            icon: Trash2,
            badge: totalTrashedCount,
          },
        ]}
      />

      {feedback ? (
        <AutoAlert type={feedback.type} message={feedback.text} onClose={() => setFeedback(null)} />
      ) : null}

      {activeTab === 'incoming' ? (
        <div className="space-y-4">
          {/* Incoming Filters */}
          <TableFilterBar
            searchValue={inSearch}
            onSearchChange={(val) => {
              setInSearch(val);
              setInPage(1);
            }}
            searchPlaceholder="Cari nomor agenda, perihal, pengirim..."
            activeFilterCount={(inSearch.trim() ? 1 : 0) + inModalFilterCount}
            onReset={resetIncomingFilters}
            resultSummary={`${incomingMeta?.total ?? 0} surat`}
            filterModalTitle="Filter Data Surat Masuk"
            filterModalDescription="Saring surat masuk berdasarkan unit tujuan, status distribusi, sifat surat, tahun akademik, borang, rantai korespondensi, berkas PDF, atau tanggal diterima."
            filterModalCount={inModalFilterCount}
            filterModalWidthClassName="max-w-3xl"
            onResetModalFilters={() => {
              setInStatus('');
              setInPriority('');
              setInUnitId('');
              setInAcademicYearId('');
              setInIsBorang('');
              setInHasThread('');
              setInHasFile('');
              setInDateFrom('');
              setInDateTo('');
              setInMyTurn(false);
              setInPage(1);
            }}
            filterModalContent={
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {accessibleUnits.length > 1 ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-in-unit" className="text-xs font-medium">
                      Unit Tujuan
                    </Label>
                    <Select
                      id="filter-in-unit"
                      value={inUnitId}
                      onChange={(e) => {
                        setInUnitId(e.target.value);
                        setInPage(1);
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

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-status" className="text-xs font-medium">
                    Status Distribusi
                  </Label>
                  <Select
                    id="filter-in-status"
                    value={inStatus}
                    onChange={(e) => {
                      setInStatus(e.target.value as IncomingLetterStatus | '');
                      setInPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    <option value="in_progress">Dalam Disposisi</option>
                    <option value="completed">Selesai Disposisi</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-priority" className="text-xs font-medium">
                    Sifat Surat
                  </Label>
                  <Select
                    id="filter-in-priority"
                    value={inPriority}
                    onChange={(e) => {
                      setInPriority(e.target.value as LetterPriority | '');
                      setInPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    <option value="biasa">Biasa</option>
                    <option value="penting">Penting</option>
                    <option value="segera">Segera</option>
                    <option value="rahasia">Rahasia</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-year" className="text-xs font-medium">
                    Tahun Akademik
                  </Label>
                  <Select
                    id="filter-in-year"
                    value={inAcademicYearId}
                    onChange={(e) => {
                      setInAcademicYearId(e.target.value);
                      setInPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    {years.map((y) => (
                      <option key={y.id} value={String(y.id)}>
                        {y.name} {y.isActive ? '(Aktif)' : ''}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-borang" className="text-xs font-medium">
                    Bukti Borang Akreditasi
                  </Label>
                  <Select
                    id="filter-in-borang"
                    value={inIsBorang}
                    onChange={(e) => {
                      setInIsBorang(e.target.value as '' | 'true' | 'false');
                      setInPage(1);
                    }}
                  >
                    <option value="">Semua Surat Masuk</option>
                    <option value="true">Hanya Bukti Borang</option>
                    <option value="false">Bukan Bukti Borang</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-thread" className="text-xs font-medium">
                    Keterkaitan Rantai Surat
                  </Label>
                  <Select
                    id="filter-in-thread"
                    value={inHasThread}
                    onChange={(e) => {
                      setInHasThread(e.target.value as '' | 'true' | 'false');
                      setInPage(1);
                    }}
                  >
                    <option value="">Semua Surat Masuk</option>
                    <option value="true">Terhubung Rantai Korespondensi</option>
                    <option value="false">Surat Mandiri (Tanpa Rantai)</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-file" className="text-xs font-medium">
                    Status Berkas PDF
                  </Label>
                  <Select
                    id="filter-in-file"
                    value={inHasFile}
                    onChange={(e) => {
                      setInHasFile(e.target.value as '' | 'true' | 'false');
                      setInPage(1);
                    }}
                  >
                    <option value="">Semua Surat Masuk</option>
                    <option value="true">Sudah Ada Berkas PDF</option>
                    <option value="false">Belum Ada Berkas PDF</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-myturn" className="text-xs font-medium">
                    Giliran Disposisi Saya
                  </Label>
                  <Select
                    id="filter-in-myturn"
                    value={inMyTurn ? 'true' : ''}
                    onChange={(e) => {
                      setInMyTurn(e.target.value === 'true');
                      setInPage(1);
                    }}
                  >
                    <option value="">Semua Surat Masuk</option>
                    <option value="true">Menunggu Baca / Disposisi Saya</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-from" className="text-xs font-medium">
                    Diterima Dari Tanggal
                  </Label>
                  <DatePicker
                    id="filter-in-from"
                    value={inDateFrom}
                    onChange={(v) => {
                      setInDateFrom(v);
                      setInPage(1);
                    }}
                    placeholder="Pilih tanggal..."
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-in-to" className="text-xs font-medium">
                    Diterima Sampai Tanggal
                  </Label>
                  <DatePicker
                    id="filter-in-to"
                    value={inDateTo}
                    onChange={(v) => {
                      setInDateTo(v);
                      setInPage(1);
                    }}
                    placeholder="Pilih tanggal..."
                  />
                </div>
              </div>
            }
          >
            <Button
              type="button"
              variant={inMyTurn ? 'default' : 'outline'}
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => {
                setInMyTurn((v) => !v);
                setInPage(1);
              }}
            >
              <MailCheck className="h-3.5 w-3.5" />
              <span>Giliran Baca Saya</span>
            </Button>
          </TableFilterBar>

          <ServerDataTable
            caption="Tabel Surat Masuk UNIVBI"
            columns={incomingColumns}
            data={incomingRows}
            page={incomingMeta?.page ?? inPage}
            limit={incomingMeta?.limit ?? 20}
            total={incomingMeta?.total ?? incomingRows.length}
            isLoading={incomingQuery.isPending}
            emptyMessage="Belum ada surat masuk yang sesuai filter."
            onPageChange={setInPage}
          />
        </div>
      ) : activeTab === 'outgoing' ? (
        <div className="space-y-4">
          {/* Outgoing Filters */}
          <TableFilterBar
            searchValue={outSearch}
            onSearchChange={(val) => {
              setOutSearch(val);
              setOutPage(1);
            }}
            searchPlaceholder="Cari nomor surat, perihal, tujuan, kode IP, NIM..."
            activeFilterCount={(outSearch.trim() ? 1 : 0) + outModalFilterCount}
            onReset={resetOutgoingFilters}
            resultSummary={`${outgoingMeta?.total ?? 0} surat`}
            filterModalTitle="Filter Data Surat Keluar"
            filterModalDescription="Saring surat keluar berdasarkan unit pengusul, status surat, tahun akademik, borang, rantai korespondensi, berkas PDF, tanda tangan basah, atau tanggal surat."
            filterModalCount={outModalFilterCount}
            filterModalWidthClassName="max-w-3xl"
            onResetModalFilters={() => {
              setOutStatus('');
              setOutUnitId('');
              setOutAcademicYearId('');
              setOutIsBorang('');
              setOutHasThread('');
              setOutHasFile('');
              setOutRequiresWetSignature('');
              setOutDateFrom('');
              setOutDateTo('');
              setOutPage(1);
            }}
            filterModalContent={
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {accessibleUnits.length > 1 ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-out-unit" className="text-xs font-medium">
                      Unit Pengusul
                    </Label>
                    <Select
                      id="filter-out-unit"
                      value={outUnitId}
                      onChange={(e) => {
                        setOutUnitId(e.target.value);
                        setOutPage(1);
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

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-status" className="text-xs font-medium">
                    Status Surat
                  </Label>
                  <Select
                    id="filter-out-status"
                    value={outStatus}
                    onChange={(e) => {
                      setOutStatus(e.target.value as OutgoingLetterStatus | '');
                      setOutPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    <option value="pending_humas">Antrean Review Humas</option>
                    <option value="revision">Perlu Revisi</option>
                    <option value="waiting_signature">Menunggu TTD Basah</option>
                    <option value="published">Terbit / Arsip Resmi</option>
                    <option value="rejected">Ditolak</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-year" className="text-xs font-medium">
                    Tahun Akademik
                  </Label>
                  <Select
                    id="filter-out-year"
                    value={outAcademicYearId}
                    onChange={(e) => {
                      setOutAcademicYearId(e.target.value);
                      setOutPage(1);
                    }}
                  >
                    <option value="">Semua</option>
                    {years.map((y) => (
                      <option key={y.id} value={String(y.id)}>
                        {y.name} {y.isActive ? '(Aktif)' : ''}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-borang" className="text-xs font-medium">
                    Bukti Borang Akreditasi
                  </Label>
                  <Select
                    id="filter-out-borang"
                    value={outIsBorang}
                    onChange={(e) => {
                      setOutIsBorang(e.target.value as '' | 'true' | 'false');
                      setOutPage(1);
                    }}
                  >
                    <option value="">Semua Surat Keluar</option>
                    <option value="true">Hanya Bukti Borang</option>
                    <option value="false">Bukan Bukti Borang</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-thread" className="text-xs font-medium">
                    Keterkaitan Rantai Surat
                  </Label>
                  <Select
                    id="filter-out-thread"
                    value={outHasThread}
                    onChange={(e) => {
                      setOutHasThread(e.target.value as '' | 'true' | 'false');
                      setOutPage(1);
                    }}
                  >
                    <option value="">Semua Surat Keluar</option>
                    <option value="true">Terhubung Rantai Korespondensi</option>
                    <option value="false">Surat Mandiri (Tanpa Rantai)</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-file" className="text-xs font-medium">
                    Status Berkas PDF
                  </Label>
                  <Select
                    id="filter-out-file"
                    value={outHasFile}
                    onChange={(e) => {
                      setOutHasFile(e.target.value as '' | 'true' | 'false');
                      setOutPage(1);
                    }}
                  >
                    <option value="">Semua Surat Keluar</option>
                    <option value="true">Sudah Ada Berkas PDF</option>
                    <option value="false">Belum Ada Berkas PDF</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-wet" className="text-xs font-medium">
                    Jenis Tanda Tangan
                  </Label>
                  <Select
                    id="filter-out-wet"
                    value={outRequiresWetSignature}
                    onChange={(e) => {
                      setOutRequiresWetSignature(e.target.value as '' | 'true' | 'false');
                      setOutPage(1);
                    }}
                  >
                    <option value="">Semua Surat Keluar</option>
                    <option value="true">Memerlukan TTD Basah</option>
                    <option value="false">Tanpa TTD Basah (Digital)</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-from" className="text-xs font-medium">
                    Tanggal Surat Dari
                  </Label>
                  <DatePicker
                    id="filter-out-from"
                    value={outDateFrom}
                    onChange={(v) => {
                      setOutDateFrom(v);
                      setOutPage(1);
                    }}
                    placeholder="Pilih tanggal..."
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="filter-out-to" className="text-xs font-medium">
                    Tanggal Surat Sampai
                  </Label>
                  <DatePicker
                    id="filter-out-to"
                    value={outDateTo}
                    onChange={(v) => {
                      setOutDateTo(v);
                      setOutPage(1);
                    }}
                    placeholder="Pilih tanggal..."
                  />
                </div>
              </div>
            }
          />

          <ServerDataTable
            caption="Tabel Surat Keluar UNIVBI"
            columns={outgoingColumns}
            data={outgoingRows}
            page={outgoingMeta?.page ?? outPage}
            limit={outgoingMeta?.limit ?? 20}
            total={outgoingMeta?.total ?? outgoingRows.length}
            isLoading={outgoingQuery.isPending}
            emptyMessage="Belum ada surat keluar yang sesuai filter."
            onPageChange={setOutPage}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs<TrashLetterKind>
              ariaLabel="Jenis Surat di Tempat Sampah"
              value={trashKind}
              onChange={(next) => {
                setTrashKind(next);
                setTrashInPage(1);
                setTrashOutPage(1);
              }}
              items={[
                {
                  id: 'incoming',
                  label: 'Surat Masuk',
                  icon: ArrowDownLeft,
                  badge: trashedIncomingMeta?.total ?? 0,
                },
                {
                  id: 'outgoing',
                  label: 'Surat Keluar',
                  icon: ArrowUpRight,
                  badge: trashedOutgoingMeta?.total ?? 0,
                },
              ]}
            />
            <p className="text-xs text-muted-foreground">
              Surat di Tempat Sampah dapat dipulihkan kembali atau dihapus permanen beserta berkas
              fisiknya.
            </p>
          </div>

          <TableFilterBar
            searchValue={trashSearch}
            onSearchChange={(val) => {
              setTrashSearch(val);
              setTrashInPage(1);
              setTrashOutPage(1);
            }}
            searchPlaceholder={
              trashKind === 'incoming'
                ? 'Cari surat masuk di Tempat Sampah...'
                : 'Cari surat keluar di Tempat Sampah...'
            }
            activeFilterCount={trashSearch.trim() ? 1 : 0}
            onReset={() => {
              setTrashSearch('');
              setTrashInPage(1);
              setTrashOutPage(1);
            }}
            resultSummary={
              trashKind === 'incoming'
                ? `${trashedIncomingMeta?.total ?? 0} surat masuk`
                : `${trashedOutgoingMeta?.total ?? 0} surat keluar`
            }
          />

          {trashKind === 'incoming' ? (
            <ServerDataTable
              caption="Tabel Tempat Sampah Surat Masuk UNIVBI"
              columns={trashedIncomingColumns}
              data={trashedIncomingRows}
              page={trashedIncomingMeta?.page ?? trashInPage}
              limit={trashedIncomingMeta?.limit ?? 20}
              total={trashedIncomingMeta?.total ?? trashedIncomingRows.length}
              isLoading={trashedIncomingQuery.isPending}
              emptyMessage="Tempat Sampah Surat Masuk masih kosong."
              onPageChange={setTrashInPage}
            />
          ) : (
            <ServerDataTable
              caption="Tabel Tempat Sampah Surat Keluar UNIVBI"
              columns={trashedOutgoingColumns}
              data={trashedOutgoingRows}
              page={trashedOutgoingMeta?.page ?? trashOutPage}
              limit={trashedOutgoingMeta?.limit ?? 20}
              total={trashedOutgoingMeta?.total ?? trashedOutgoingRows.length}
              isLoading={trashedOutgoingQuery.isPending}
              emptyMessage="Tempat Sampah Surat Keluar masih kosong."
              onPageChange={setTrashOutPage}
            />
          )}
        </div>
      )}

      {/* Modal: Registrasi Surat Masuk */}
      {showIncomingModal ? (
        <CreateIncomingModal
          units={units}
          years={years}
          candidates={candidates}
          defaultUnitId={user?.unit?.id}
          onClose={() => setShowIncomingModal(false)}
          onCreated={(id) => {
            setShowIncomingModal(false);
            void navigate({ to: '/admin/letters/incoming/$id', params: { id: String(id) } });
          }}
        />
      ) : null}

      {/* Modal: Ajukan Surat Keluar */}
      {showOutgoingModal ? (
        <CreateOutgoingModal
          units={units}
          years={years}
          defaultUnitId={user?.unit?.id}
          canSelectAnyUnit={canManageCentral}
          onClose={() => setShowOutgoingModal(false)}
          onCreated={(id) => {
            setShowOutgoingModal(false);
            void navigate({ to: '/admin/letters/outgoing/$id', params: { id: String(id) } });
          }}
        />
      ) : null}

      {/* Modal: Ambil Nomor (Kertas Fisik) */}
      {showQuickNumberModal ? (
        <QuickTakeNumberModal
          units={units}
          years={years}
          defaultUnitId={user?.unit?.id}
          onClose={() => setShowQuickNumberModal(false)}
          onCreated={(id) => {
            setShowQuickNumberModal(false);
            void navigate({ to: '/admin/letters/outgoing/$id', params: { id: String(id) } });
          }}
        />
      ) : null}
      {/* Modal: Konfirmasi Hapus Surat */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.mode === 'force'
            ? deleteTarget.kind === 'incoming'
              ? 'Hapus Permanen Surat Masuk'
              : 'Hapus Permanen Surat Keluar'
            : deleteTarget?.kind === 'incoming'
              ? 'Pindahkan Surat Masuk ke Tempat Sampah'
              : 'Pindahkan Surat Keluar ke Tempat Sampah'
        }
        description={
          deleteTarget?.mode === 'force'
            ? `Yakin ingin menghapus permanen surat "${deleteTarget.subject}"? Data dan berkas PDF/Word fisiknya akan dihapus permanen dan tidak dapat dipulihkan.`
            : `Yakin ingin memindahkan surat "${deleteTarget?.subject ?? ''}" ke Tempat Sampah? Surat masih dapat dipulihkan kembali dari tab Tempat Sampah. Surat yang masih memiliki balasan aktif tidak dapat dihapus.`
        }
        confirmLabel={deleteTarget?.mode === 'force' ? 'Hapus Permanen' : 'Pindahkan ke Sampah'}
        destructive
        isLoading={
          deleteIncomingMutation.isPending ||
          deleteOutgoingMutation.isPending ||
          forceDeleteIncomingMutation.isPending ||
          forceDeleteOutgoingMutation.isPending
        }
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            if (deleteTarget.mode === 'force') {
              if (deleteTarget.kind === 'incoming') {
                await forceDeleteIncomingMutation.mutateAsync(deleteTarget.id);
                setFeedback({
                  type: 'success',
                  text: `Surat masuk "${deleteTarget.subject}" berhasil dihapus permanen.`,
                });
              } else {
                await forceDeleteOutgoingMutation.mutateAsync(deleteTarget.id);
                setFeedback({
                  type: 'success',
                  text: `Surat keluar "${deleteTarget.subject}" berhasil dihapus permanen.`,
                });
              }
            } else if (deleteTarget.kind === 'incoming') {
              await deleteIncomingMutation.mutateAsync(deleteTarget.id);
              setFeedback({
                type: 'success',
                text: `Surat masuk "${deleteTarget.subject}" berhasil dipindahkan ke Tempat Sampah.`,
              });
            } else {
              await deleteOutgoingMutation.mutateAsync(deleteTarget.id);
              setFeedback({
                type: 'success',
                text: `Surat keluar "${deleteTarget.subject}" berhasil dipindahkan ke Tempat Sampah.`,
              });
            }
          } catch (err) {
            setFeedback({
              type: 'error',
              text: err instanceof Error ? err.message : 'Gagal menghapus surat.',
            });
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

interface SimpleUnit {
  id: number;
  code: string;
  name: string;
  accreditationInstrument?: string | null;
}

interface SimpleYear {
  id: number;
  name: string;
  isActive: boolean;
}

interface SimpleCandidate {
  id: number;
  name: string;
  positionTitle: string | null;
  unitCode: string | null;
  unitName: string | null;
}

function CreateIncomingModal(props: {
  units: SimpleUnit[];
  years: SimpleYear[];
  candidates: SimpleCandidate[];
  defaultUnitId?: number;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const createMutation = useCreateIncomingMutation();

  const activeYear = props.years.find((y) => y.isActive);
  const [unitId, setUnitId] = useState(String(props.defaultUnitId ?? props.units[0]?.id ?? ''));
  const [academicYearId, setAcademicYearId] = useState(activeYear ? String(activeYear.id) : '');
  const [senderName, setSenderName] = useState('');
  const [externalLetterNumber, setExternalLetterNumber] = useState('');
  const [externalLetterDate, setExternalLetterDate] = useState('');
  const [receivedDate, setReceivedDate] = useState(todayIso());
  const [subject, setSubject] = useState('');
  const [summary, setSummary] = useState('');
  const [priority, setPriority] = useState<LetterPriority>('biasa');
  const [isBorang, setIsBorang] = useState(false);
  const [criterionIds, setCriterionIds] = useState<number[]>([]);
  const [correspondence, setCorrespondence] = useState<SelectedCorrespondenceLink | null>(null);
  const [recipients, setRecipients] = useState<RecipientRowDraft[]>([
    { recipientUserId: '', instructionNote: '' },
  ]);
  const [file, setFile] = useState<File | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const selectedUnit = props.units.find((u) => String(u.id) === unitId);
  const unitInstrument = selectedUnit?.accreditationInstrument ?? undefined;
  const unitCriteriaQuery = useAccreditationCriteriaQuery(unitInstrument);
  const filteredCriteria = unitCriteriaQuery.data ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);

    const validRecipients = recipients
      .filter((r) => r.recipientUserId !== '')
      .map((r, idx) => ({
        stepOrder: idx + 1,
        recipientUserId: Number(r.recipientUserId),
        instructionNote: r.instructionNote.trim() || null,
      }));

    const fd = new FormData();
    fd.append('unitId', unitId);
    if (academicYearId) fd.append('academicYearId', academicYearId);
    fd.append('senderName', senderName);
    if (externalLetterNumber.trim()) fd.append('externalLetterNumber', externalLetterNumber.trim());
    if (externalLetterDate) fd.append('externalLetterDate', externalLetterDate);
    fd.append('receivedDate', receivedDate);
    fd.append('subject', subject);
    if (summary.trim()) fd.append('summary', summary.trim());
    fd.append('priority', priority);
    fd.append('isBorang', String(isBorang));
    if (isBorang && criterionIds.length > 0) {
      fd.append('criterionIds', JSON.stringify(criterionIds));
    }
    if (correspondence) {
      fd.append('replyToLetterType', correspondence.replyToLetterType);
      fd.append('replyToLetterId', String(correspondence.replyToLetterId));
      fd.append('relationType', correspondence.relationType);
    }
    fd.append('recipients', JSON.stringify(validRecipients));
    if (file) fd.append('file', file);

    try {
      const res = await createMutation.mutateAsync(fd);
      props.onCreated(res.data.id);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal meregistrasi surat masuk');
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      title="Registrasi Surat Masuk Baru"
      widthClassName="max-w-2xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {errMsg ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errMsg}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="in-unit">Unit Tujuan *</Label>
            <Select
              id="in-unit"
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                setCriterionIds([]);
              }}
              required
            >
              <option value="">-- Pilih Unit --</option>
              {props.units.map((u) => (
                <option key={u.id} value={u.id}>
                  [{u.code}] {u.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="in-year">Tahun Akademik</Label>
            <Select
              id="in-year"
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
            >
              <option value="">-- Opsional --</option>
              {props.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isActive ? '(Aktif)' : ''}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="in-sender">Pengirim / Instansi Asal *</Label>
            <Input
              id="in-sender"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Contoh: LLDIKTI Wilayah II"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="in-received">Tanggal Diterima *</Label>
            <Input
              id="in-received"
              type="date"
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="in-ext-num">No. Surat Eksternal</Label>
            <Input
              id="in-ext-num"
              value={externalLetterNumber}
              onChange={(e) => setExternalLetterNumber(e.target.value)}
              placeholder="Opsional"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="in-ext-date">Tgl Surat Eksternal</Label>
            <Input
              id="in-ext-date"
              type="date"
              value={externalLetterDate}
              onChange={(e) => setExternalLetterDate(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="in-prio">Prioritas</Label>
            <Select
              id="in-prio"
              value={priority}
              onChange={(e) => setPriority(e.target.value as LetterPriority)}
            >
              <option value="biasa">Biasa</option>
              <option value="penting">Penting</option>
              <option value="segera">Segera</option>
              <option value="rahasia">Rahasia</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="in-subject">Perihal Surat *</Label>
          <Input
            id="in-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Perihal ringkas surat masuk"
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="in-summary">Ringkasan Isi (Opsional)</Label>
          <textarea
            id="in-summary"
            rows={2}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="in-file">Scan PDF Surat Masuk (Opsional — bisa diunggah menyusul)</Label>
          <FileUpload
            id="in-file"
            accept=".pdf,application/pdf"
            value={file}
            onChange={setFile}
            compact
            label="Tarik scan PDF surat masuk ke sini atau klik untuk memilih"
          />
        </div>

        {/* Stepped Recipients 1..6 */}
        <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              Alur Disposisi Berjenjang (Maksimal 6 Tahap — Warek I / Warek II / Senat / Unit)
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={recipients.length >= 6}
              onClick={() =>
                setRecipients((prev) => [...prev, { recipientUserId: '', instructionNote: '' }])
              }
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Tahap</span>
            </Button>
          </div>

          <div className="space-y-2">
            {recipients.map((rec, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded border border-border bg-card p-2 sm:grid-cols-12"
              >
                <div className="flex items-center text-xs font-semibold text-muted-foreground sm:col-span-1">
                  #{idx + 1}
                </div>
                <div className="sm:col-span-6">
                  <Select
                    className="h-8 text-xs"
                    value={rec.recipientUserId}
                    onChange={(e) =>
                      setRecipients((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, recipientUserId: e.target.value } : item,
                        ),
                      )
                    }
                  >
                    <option value="">-- Pilih Penerima Disposisi --</option>
                    {props.candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.unitCode ?? 'UNIVBI'}] {c.name}
                        {c.positionTitle ? ` — ${c.positionTitle}` : ''}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:col-span-4">
                  <Input
                    className="h-8 text-xs"
                    placeholder="Instruksi singkat (opsional)"
                    value={rec.instructionNote}
                    onChange={(e) =>
                      setRecipients((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, instructionNote: e.target.value } : item,
                        ),
                      )
                    }
                  />
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() => setRecipients((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Hapus tahap disposisi"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Correspondence Picker */}
        <CorrespondencePicker value={correspondence} onChange={setCorrespondence} />

        {/* Borang Toggle */}
        <div className="space-y-2 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={isBorang}
                onChange={(e) => setIsBorang(e.target.checked)}
              />
              <span>Tandai sebagai Bukti Borang Akreditasi</span>
            </label>
            {unitInstrument ? (
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                Instrumen: {unitInstrument}
              </span>
            ) : null}
          </div>
          {isBorang ? (
            unitCriteriaQuery.isPending ? (
              <p className="pt-1 text-xs text-muted-foreground">Memuat kriteria borang...</p>
            ) : filteredCriteria.length > 0 ? (
              <div className="max-h-32 space-y-1 overflow-y-auto pt-1 text-xs">
                {filteredCriteria.map((c) => (
                  <label key={c.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={criterionIds.includes(c.id)}
                      onChange={(e) =>
                        setCriterionIds((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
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
          <Button type="button" variant="outline" onClick={props.onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Menyimpan...' : 'Simpan & Terbitkan Agenda'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}

function CreateOutgoingModal(props: {
  units: SimpleUnit[];
  years: SimpleYear[];
  defaultUnitId?: number;
  canSelectAnyUnit: boolean;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const createMutation = useCreateOutgoingMutation();

  const activeYear = props.years.find((y) => y.isActive);
  const [unitId, setUnitId] = useState(String(props.defaultUnitId ?? props.units[0]?.id ?? ''));
  const [academicYearId, setAcademicYearId] = useState(activeYear ? String(activeYear.id) : '');
  const [destinationOrganization, setDestinationOrganization] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [letterDate, setLetterDate] = useState(todayIso());
  const [requiresWetSignature, setRequiresWetSignature] = useState(false);
  const [isBorang, setIsBorang] = useState(false);
  const [criterionIds, setCriterionIds] = useState<number[]>([]);
  const [correspondence, setCorrespondence] = useState<SelectedCorrespondenceLink | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [copiedWordCode, setCopiedWordCode] = useState<string | null>(null);

  const selectedUnit = props.units.find((u) => String(u.id) === unitId);
  const unitInstrument = selectedUnit?.accreditationInstrument ?? undefined;
  const unitCriteriaQuery = useAccreditationCriteriaQuery(unitInstrument);
  const filteredCriteria = unitCriteriaQuery.data ?? [];
  const wordNumberPreview = selectedUnit
    ? buildOutgoingWordNumberPreview(selectedUnit.code, letterDate)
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);

    if (!file && !requiresWetSignature) {
      setErrMsg('Berkas surat (.pdf/.docx/.doc) wajib diunggah kecuali TTD Basah diaktifkan.');
      return;
    }

    const fd = new FormData();
    fd.append('unitId', unitId);
    if (academicYearId) fd.append('academicYearId', academicYearId);
    fd.append('destinationOrganization', destinationOrganization);
    fd.append('subject', subject);
    if (description.trim()) fd.append('description', description.trim());
    fd.append('letterDate', letterDate);
    fd.append('requiresWetSignature', String(requiresWetSignature));
    fd.append('isBorang', String(isBorang));
    if (isBorang && criterionIds.length > 0) {
      fd.append('criterionIds', JSON.stringify(criterionIds));
    }
    if (correspondence) {
      fd.append('replyToLetterType', correspondence.replyToLetterType);
      fd.append('replyToLetterId', String(correspondence.replyToLetterId));
      fd.append('relationType', correspondence.relationType);
    }
    if (file) fd.append('file', file);

    try {
      const res = await createMutation.mutateAsync(fd);
      props.onCreated(res.data.id);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal mengajukan surat keluar');
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      title="Ajukan Surat Keluar Baru"
      widthClassName="max-w-2xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {errMsg ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errMsg}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="out-unit">Unit Pengusul *</Label>
            <Select
              id="out-unit"
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                setCriterionIds([]);
              }}
              disabled={!props.canSelectAnyUnit && Boolean(props.defaultUnitId)}
              required
            >
              <option value="">-- Pilih Unit --</option>
              {props.units.map((u) => (
                <option key={u.id} value={u.id}>
                  [{u.code}] {u.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="out-date">Tanggal Surat *</Label>
            <Input
              id="out-date"
              type="date"
              value={letterDate}
              onChange={(e) => setLetterDate(e.target.value)}
              required
            />
          </div>
        </div>

        {selectedUnit ? (
          <div className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Kode Penomoran Otomatis Word (.docx)</span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Tempelkan kode berikut pada naskah Word Anda agar sistem mengisi nomor surat keluar
                resmi secara otomatis saat diterbitkan.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
              <div className="min-w-0">
                <code className="font-mono text-sm font-bold text-primary">{'{NOMOR_SURAT}'}</code>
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
              {OPTIONAL_OUTGOING_WORD_PLACEHOLDERS.map((item) => {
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

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="out-dest">Tujuan Instansi / Penerima *</Label>
            <Input
              id="out-dest"
              value={destinationOrganization}
              onChange={(e) => setDestinationOrganization(e.target.value)}
              placeholder="Contoh: Dinas Pendidikan Kota Lubuklinggau"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="out-year">Tahun Akademik</Label>
            <Select
              id="out-year"
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
            >
              <option value="">-- Opsional --</option>
              {props.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isActive ? '(Aktif)' : ''}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="out-subject">Perihal Surat *</Label>
          <Input
            id="out-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="out-desc">Keterangan Tambahan</Label>
          <textarea
            id="out-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
          />
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={requiresWetSignature}
              onChange={(e) => setRequiresWetSignature(e.target.checked)}
            />
            <span>Memerlukan Tanda Tangan Basah & Cap Fisik (Upload scan PDF menyusul)</span>
          </label>
          <div className="space-y-1.5 pt-1">
            <Label htmlFor="out-file">
              Berkas Naskah (.pdf / .docx / .doc){requiresWetSignature ? ' (Opsional)' : ' *'}
            </Label>
            <FileUpload
              id="out-file"
              accept=".pdf,.docx,.doc"
              value={file}
              onChange={setFile}
              compact
              label="Tarik berkas surat keluar (.pdf / .docx) ke sini atau klik untuk memilih"
            />
          </div>
        </div>

        <CorrespondencePicker value={correspondence} onChange={setCorrespondence} />

        <div className="space-y-2 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={isBorang}
                onChange={(e) => setIsBorang(e.target.checked)}
              />
              <span>Tandai sebagai Bukti Borang Akreditasi</span>
            </label>
            {unitInstrument ? (
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                Instrumen: {unitInstrument}
              </span>
            ) : null}
          </div>
          {isBorang ? (
            unitCriteriaQuery.isPending ? (
              <p className="pt-1 text-xs text-muted-foreground">Memuat kriteria borang...</p>
            ) : filteredCriteria.length > 0 ? (
              <div className="max-h-32 space-y-1 overflow-y-auto pt-1 text-xs">
                {filteredCriteria.map((c) => (
                  <label key={c.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={criterionIds.includes(c.id)}
                      onChange={(e) =>
                        setCriterionIds((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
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
          <Button type="button" variant="outline" onClick={props.onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Mengirim...' : 'Ajukan Surat Keluar'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}

function QuickTakeNumberModal(props: {
  units: SimpleUnit[];
  years: SimpleYear[];
  defaultUnitId?: number;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const quickMutation = useQuickTakeNumberMutation();

  const activeYear = props.years.find((y) => y.isActive);
  const [unitId, setUnitId] = useState(String(props.defaultUnitId ?? props.units[0]?.id ?? ''));
  const [academicYearId, setAcademicYearId] = useState(activeYear ? String(activeYear.id) : '');
  const [letterDate, setLetterDate] = useState(todayIso());
  const [destinationOrganization, setDestinationOrganization] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isBorang, setIsBorang] = useState(false);
  const [criterionIds, setCriterionIds] = useState<number[]>([]);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const parsedUnitId = Number(unitId) || undefined;
  const previewQuery = usePreviewOutgoingNumberQuery(parsedUnitId, letterDate);
  const selectedUnit = props.units.find((u) => String(u.id) === unitId);
  const unitInstrument = selectedUnit?.accreditationInstrument ?? undefined;
  const unitCriteriaQuery = useAccreditationCriteriaQuery(unitInstrument);
  const filteredCriteria = unitCriteriaQuery.data ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);

    try {
      const created = await quickMutation.mutateAsync({
        unitId: Number(unitId),
        academicYearId: academicYearId ? Number(academicYearId) : null,
        letterDate,
        destinationOrganization,
        subject,
        description: description.trim() || null,
        isBorang,
        criterionIds: isBorang ? criterionIds : [],
      });
      props.onCreated(created.id);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal mengambil nomor fisik');
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      title="Ambil Nomor Surat Keluar (Kertas Fisik)"
      widthClassName="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {errMsg ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errMsg}
          </div>
        ) : null}

        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-center">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Estimasi Nomor Surat Berikutnya (Real-Time)
          </div>
          <div className="mt-1 font-mono text-base font-bold text-primary">
            {previewQuery.isPending
              ? 'Menghitung...'
              : (previewQuery.data?.previewNumber ?? 'Pilih unit terlebih dahulu')}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Nomor diterbitkan secara atomik saat disimpan dengan status Menunggu TTD Basah.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="qn-unit">Unit *</Label>
            <Select
              id="qn-unit"
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                setCriterionIds([]);
              }}
              required
            >
              <option value="">-- Pilih Unit --</option>
              {props.units.map((u) => (
                <option key={u.id} value={u.id}>
                  [{u.code}] {u.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="qn-date">Tanggal Surat *</Label>
            <Input
              id="qn-date"
              type="date"
              value={letterDate}
              onChange={(e) => setLetterDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="qn-year">Tahun Akademik</Label>
          <Select
            id="qn-year"
            value={academicYearId}
            onChange={(e) => setAcademicYearId(e.target.value)}
          >
            <option value="">-- Opsional --</option>
            {props.years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name} {y.isActive ? '(Aktif)' : ''}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="qn-dest">Tujuan Instansi *</Label>
          <Input
            id="qn-dest"
            value={destinationOrganization}
            onChange={(e) => setDestinationOrganization(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="qn-subject">Perihal Surat *</Label>
          <Input
            id="qn-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="qn-desc">Catatan Singkat (Opsional)</Label>
          <Input
            id="qn-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={isBorang}
                onChange={(e) => setIsBorang(e.target.checked)}
              />
              <span>Tandai sebagai Bukti Borang Akreditasi</span>
            </label>
            {unitInstrument ? (
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                Instrumen: {unitInstrument}
              </span>
            ) : null}
          </div>
          {isBorang ? (
            unitCriteriaQuery.isPending ? (
              <p className="pt-1 text-xs text-muted-foreground">Memuat kriteria borang...</p>
            ) : filteredCriteria.length > 0 ? (
              <div className="max-h-32 space-y-1 overflow-y-auto pt-1 text-xs">
                {filteredCriteria.map((c) => (
                  <label key={c.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={criterionIds.includes(c.id)}
                      onChange={(e) =>
                        setCriterionIds((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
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
          <Button type="button" variant="outline" onClick={props.onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={quickMutation.isPending}>
            {quickMutation.isPending ? 'Menerbitkan...' : 'Terbitkan Nomor Fisik'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
