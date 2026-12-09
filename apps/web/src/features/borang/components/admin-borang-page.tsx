import { useMemo, useState, type FormEvent } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ACCREDITATION_INSTRUMENTS,
  configureAssessorAccessSchema,
  PERMISSIONS,
  SUBTREE_LEADER_ROLES,
  type AccreditationInstrument,
  type BorangSourceType,
  type RoleName,
} from '@dms/shared';
import {
  Archive,
  BarChart3,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { ShineStatCard } from '@/components/shared/shine-stat-card';
import { StatusBadge, type StatusTone } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  useAcademicYearsQuery,
  useAccreditationCriteriaQuery,
  useUnitsQuery,
} from '@/features/master/api';
import { hasAnyClientPermission } from '@/lib/rbac';
import {
  useAdminBorangListQuery,
  useAssessorConfigsQuery,
  useBorangStatsQuery,
  useConfigureAssessorMutation,
  useRebuildBorangMutation,
} from '../api';

type BorangTab = 'stats' | 'evidences' | 'assessor';

interface AssessorConfigRow {
  id: number;
  code: string;
  name: string;
  type: string;
  degreeLevel: string | null;
  accreditationInstrument: string | null;
  accreditationGrade: string | null;
  isAssessorAccessActive: boolean;
  assessorAccessStart: string | null;
  assessorAccessEnd: string | null;
  hasPasscode: boolean;
  assessorNotes: string | null;
  eligibleCount: number;
  portalStatus: 'active' | 'disabled' | 'not_started' | 'expired';
  canConfigure: boolean;
}

function portalStatusMeta(status: AssessorConfigRow['portalStatus']): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case 'active':
      return { label: 'Aktif / Terbuka', tone: 'success' };
    case 'not_started':
      return { label: 'Terjadwal', tone: 'info' };
    case 'expired':
      return { label: 'Kedaluwarsa', tone: 'warning' };
    default:
      return { label: 'Nonaktif', tone: 'neutral' };
  }
}

export function AdminBorangPage() {
  const [activeTab, setActiveTab] = useState<BorangTab>('stats');

  const meQuery = useCurrentUserQuery();
  const me = meQuery.data;
  const hasGlobalScope = hasAnyClientPermission(me, [
    PERMISSIONS.DOCUMENT_SCOPE_GLOBAL,
    PERMISSIONS.DOCUMENT_QUALITY_AUDIT,
    PERMISSIONS.LETTER_MANAGE_CENTRAL,
  ]);
  const canSubtree =
    hasAnyClientPermission(me, [PERMISSIONS.DOCUMENT_SCOPE_SUBTREE]) ||
    Boolean(me?.roles.some((r) => SUBTREE_LEADER_ROLES.includes(r as RoleName)));
  const canRebuild = hasAnyClientPermission(me, [
    PERMISSIONS.BORANG_CONFIGURE_ASSESSOR,
    PERMISSIONS.DOCUMENT_SCOPE_GLOBAL,
  ]);

  // Shared cascading filters: Unit (wajib 1) -> Instrumen (otomatis dari unit) -> Tahun Akademik
  const [unitId, setUnitId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');

  // Evidence list filters
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [sourceType, setSourceType] = useState<BorangSourceType | ''>('');
  const [criterionId, setCriterionId] = useState('');
  const [onlyEligible, setOnlyEligible] = useState<boolean>(true);

  // Assessor config table filters
  const [cfgSearch, setCfgSearch] = useState('');
  const [cfgPortalStatus, setCfgPortalStatus] = useState<
    '' | 'active' | 'not_started' | 'expired' | 'disabled'
  >('');
  const [cfgInstrument, setCfgInstrument] = useState('');

  // Assessor config modal/form state
  const [editingUnit, setEditingUnit] = useState<AssessorConfigRow | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [passcode, setPasscode] = useState('');
  const [clearPasscode, setClearPasscode] = useState(false);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedUnitCode, setCopiedUnitCode] = useState<string | null>(null);

  const unitsQuery = useUnitsQuery();
  const yearsQuery = useAcademicYearsQuery();

  // Hanya unit dalam cakupan akses user yang SUDAH memiliki instrumen/lembaga akreditasi
  const accessibleUnits = useMemo(() => {
    const all = (unitsQuery.data ?? []).filter((u) => Boolean(u.accreditationInstrument));
    if (hasGlobalScope) return all;
    const myUnit = me?.unit;
    if (!myUnit) return [];
    const myPath = myUnit.materializedPath;
    return all.filter(
      (u) =>
        u.id === myUnit.id ||
        (canSubtree && myPath && u.materializedPath && u.materializedPath.startsWith(`${myPath}.`)),
    );
  }, [unitsQuery.data, hasGlobalScope, canSubtree, me?.unit]);

  // Default unit: pilihan user -> unit milik user -> unit pertama yang dapat diakses
  const effectiveUnitId = useMemo(() => {
    if (unitId && accessibleUnits.some((u) => String(u.id) === unitId)) {
      return unitId;
    }
    if (me?.unit?.id && accessibleUnits.some((u) => u.id === me.unit?.id)) {
      return String(me.unit.id);
    }
    return accessibleUnits[0] ? String(accessibleUnits[0].id) : '';
  }, [unitId, accessibleUnits, me?.unit?.id]);

  const selectedUnit = useMemo(
    () => accessibleUnits.find((u) => String(u.id) === effectiveUnitId),
    [accessibleUnits, effectiveUnitId],
  );
  const effectiveInstrument = (selectedUnit?.accreditationInstrument ?? '') as
    AccreditationInstrument | '';

  const criteriaQuery = useAccreditationCriteriaQuery(effectiveInstrument || undefined);

  const statsQuery = useBorangStatsQuery({
    unitId: effectiveUnitId ? Number(effectiveUnitId) : undefined,
    instrument: effectiveInstrument || undefined,
    academicYearId: academicYearId ? Number(academicYearId) : undefined,
  });

  const listQuery = useAdminBorangListQuery({
    page,
    q: search.trim() || undefined,
    unitId: effectiveUnitId ? Number(effectiveUnitId) : undefined,
    sourceType: sourceType || undefined,
    criterionId: criterionId ? Number(criterionId) : undefined,
    academicYearId: academicYearId ? Number(academicYearId) : undefined,
    instrument: effectiveInstrument || undefined,
    onlyEligible,
  });

  const configsQuery = useAssessorConfigsQuery();
  const configureMutation = useConfigureAssessorMutation();
  const rebuildMutation = useRebuildBorangMutation();

  const years = yearsQuery.data ?? [];
  const criteria = effectiveInstrument ? (criteriaQuery.data ?? []) : [];
  const stats = statsQuery.data;
  const configs: AssessorConfigRow[] = useMemo(() => configsQuery.data ?? [], [configsQuery.data]);

  const filteredConfigs = useMemo(() => {
    const term = cfgSearch.trim().toLowerCase();
    return configs.filter((u) => {
      if (cfgPortalStatus && u.portalStatus !== cfgPortalStatus) return false;
      if (cfgInstrument && u.accreditationInstrument !== cfgInstrument) return false;
      if (
        term &&
        !u.code.toLowerCase().includes(term) &&
        !u.name.toLowerCase().includes(term) &&
        !(u.accreditationInstrument ?? '').toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [configs, cfgSearch, cfgPortalStatus, cfgInstrument]);

  const openConfigForm = (u: AssessorConfigRow) => {
    setEditingUnit(u);
    setIsActive(u.isAssessorAccessActive);
    setStartDate(u.assessorAccessStart ?? '');
    setEndDate(u.assessorAccessEnd ?? '');
    setPasscode('');
    setClearPasscode(false);
    setNotes(u.assessorNotes ?? '');
    setFeedback(null);
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    setFeedback(null);

    const parsed = configureAssessorAccessSchema.safeParse({
      isAssessorAccessActive: isActive,
      assessorAccessStart: startDate || null,
      assessorAccessEnd: endDate || null,
      ...(clearPasscode
        ? { clearPasscode: true }
        : passcode.trim()
          ? { assessorPasscode: passcode.trim() }
          : {}),
      assessorNotes: notes.trim() || null,
    });

    if (!parsed.success) {
      setFeedback({
        type: 'err',
        text: parsed.error.issues[0]?.message ?? 'Konfigurasi akses asesor tidak valid',
      });
      return;
    }

    try {
      await configureMutation.mutateAsync({ unitId: editingUnit.id, input: parsed.data });
      setFeedback({
        type: 'ok',
        text: `Konfigurasi Portal Asesor untuk unit ${editingUnit.code} berhasil disimpan.`,
      });
      setEditingUnit(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi portal asesor',
      });
    }
  };

  const handleRebuild = async () => {
    setFeedback(null);
    try {
      const res = await rebuildMutation.mutateAsync();
      setFeedback({
        type: 'ok',
        text: `Sinkronisasi ulang selesai: ${res.documentsSynced} dokumen, ${res.incomingSynced} surat masuk, ${res.outgoingSynced} surat keluar.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan ulang Bank Data Borang',
      });
    }
  };

  const handleCopyPortalLink = async (unitCode: string) => {
    const url = `${window.location.origin}/bukti-borang/unit/${encodeURIComponent(unitCode)}`;
    await navigator.clipboard.writeText(url);
    setCopiedUnitCode(unitCode);
    setFeedback({ type: 'ok', text: `Tautan Portal Asesor [${unitCode}] berhasil disalin.` });
    window.setTimeout(() => setCopiedUnitCode(null), 2000);
  };

  type EvidenceRow = NonNullable<typeof listQuery.data>['data'][number];
  const evidenceRows = listQuery.data?.data ?? [];
  const evidenceMeta = listQuery.data?.meta;

  const evidenceColumns = useMemo<ColumnDef<DmsTableFeatures, EvidenceRow, unknown>[]>(
    () => [
      {
        accessorKey: 'title',
        header: 'Judul & Referensi',
        cell: ({ row }) => {
          const refLine = `${row.original.referenceNumber ?? 'Belum bernomor'}${row.original.issuedDate ? ` • ${row.original.issuedDate}` : ''}`;
          return (
            <div className="max-w-[280px] space-y-0.5">
              <div
                className="truncate text-xs font-semibold text-foreground"
                title={row.original.title}
              >
                {row.original.title}
              </div>
              <div className="truncate font-mono text-[11px] text-muted-foreground" title={refLine}>
                {refLine}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'unitCode',
        header: 'Unit & Sumber',
        cell: ({ row }) => (
          <div className="max-w-[200px] space-y-0.5">
            <div
              className="truncate text-xs font-semibold text-foreground"
              title={row.original.unitCode}
            >
              {row.original.unitCode}
            </div>
            <div
              className="truncate text-[11px] text-muted-foreground"
              title={row.original.categoryLabel}
            >
              {row.original.categoryLabel}
            </div>
          </div>
        ),
      },
      {
        id: 'criteria',
        header: 'Kriteria',
        cell: ({ row }) => {
          const list = row.original.criteria;
          if (list.length === 0) {
            return (
              <span className="whitespace-nowrap text-xs text-muted-foreground">
                Belum dipetakan
              </span>
            );
          }
          const visible = list.slice(0, 2);
          const extra = list.length - visible.length;
          const fullTitle = list.map((c) => `${c.code} (${c.instrumentSource})`).join(', ');
          return (
            <div className="flex items-center gap-1 whitespace-nowrap" title={fullTitle}>
              {visible.map((c) => (
                <StatusBadge key={c.id} label={`${c.code} (${c.instrumentSource})`} tone="info" />
              ))}
              {extra > 0 ? <StatusBadge label={`+${extra}`} tone="neutral" /> : null}
            </div>
          );
        },
      },
      {
        accessorKey: 'isEligible',
        header: 'Status & Statistik',
        cell: ({ row }) => (
          <div className="space-y-0.5 text-xs">
            <StatusBadge
              label={row.original.isEligible ? 'Eligible Asesor' : 'Belum Eligible'}
              tone={row.original.isEligible ? 'success' : 'warning'}
            />
            <div className="whitespace-nowrap text-[11px] text-muted-foreground">
              {row.original.viewsCount} lihat • {row.original.downloadsCount} unduh
            </div>
          </div>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => {
          const r = row.original;
          const toPath =
            r.sourceType === 'document'
              ? '/admin/documents/$id'
              : r.sourceType === 'incoming_letter'
                ? '/admin/letters/incoming/$id'
                : '/admin/letters/outgoing/$id';
          const label =
            r.sourceType === 'document'
              ? 'Buka Dokumen'
              : r.sourceType === 'incoming_letter'
                ? 'Buka SM'
                : 'Buka SKL';
          return (
            <TableRowActions
              className="w-full"
              actions={[
                {
                  key: 'open',
                  label,
                  icon: Eye,
                  tone: 'primary',
                  showLabel: true,
                  to: toPath,
                  params: { id: String(r.sourceId) },
                },
              ]}
            />
          );
        },
      },
    ],
    [],
  );

  const [cfgPage, setCfgPage] = useState(1);
  const cfgPageSize = 15;
  const pagedConfigs = useMemo(
    () => filteredConfigs.slice((cfgPage - 1) * cfgPageSize, cfgPage * cfgPageSize),
    [filteredConfigs, cfgPage],
  );

  const assessorColumns = useMemo<ColumnDef<DmsTableFeatures, AssessorConfigRow, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Unit / Prodi',
        cell: ({ row }) => {
          const titleText = `[${row.original.code}] ${row.original.name}`;
          const subText = `${row.original.accreditationInstrument ?? 'Belum set instrumen'}${row.original.accreditationGrade ? ` • ${row.original.accreditationGrade}` : ''}`;
          return (
            <div className="max-w-[260px] space-y-0.5">
              <div className="truncate text-xs font-semibold text-foreground" title={titleText}>
                {titleText}
              </div>
              <div className="truncate text-[11px] text-muted-foreground" title={subText}>
                {subText}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'eligibleCount',
        header: 'Bukti Eligible',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-semibold tabular-nums">
            {row.original.eligibleCount}
          </span>
        ),
      },
      {
        accessorKey: 'portalStatus',
        header: 'Jendela Akses',
        cell: ({ row }) => {
          const ps = portalStatusMeta(row.original.portalStatus);
          return (
            <div className="space-y-0.5 text-xs">
              <StatusBadge label={ps.label} tone={ps.tone} />
              <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                {row.original.assessorAccessStart || row.original.assessorAccessEnd
                  ? `${row.original.assessorAccessStart ?? '∞'} s.d. ${row.original.assessorAccessEnd ?? '∞'}`
                  : 'Tanpa batas tanggal'}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'hasPasscode',
        header: 'Keamanan',
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.hasPasscode ? 'Passcode Aktif' : 'Tanpa Passcode'}
            tone={row.original.hasPasscode ? 'info' : 'neutral'}
          />
        ),
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => {
          const u = row.original;
          return (
            <TableRowActions
              className="w-full"
              actions={[
                {
                  key: 'configure',
                  label: 'Atur',
                  icon: Settings2,
                  tone: 'primary',
                  showLabel: true,
                  hidden: !u.canConfigure,
                  onClick: () => openConfigForm(u),
                },
                {
                  key: 'copy',
                  label: copiedUnitCode === u.code ? 'Tersalin' : 'Salin Link',
                  icon: Copy,
                  tone: 'default',
                  onClick: () => void handleCopyPortalLink(u.code),
                },
                {
                  key: 'open-portal',
                  label: `Buka Portal Asesor ${u.code}`,
                  icon: ExternalLink,
                  tone: 'primary',
                  href: `/bukti-borang/unit/${encodeURIComponent(u.code)}`,
                  target: '_blank',
                  rel: 'noreferrer',
                },
              ]}
            />
          );
        },
      },
    ],
    [copiedUnitCode],
  );

  const maxCritCount = Math.max(1, ...(stats?.byCriteria.map((c) => c.evidenceCount) ?? [1]));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Bank Data Borang Akreditasi & Portal Asesor"
        description="Statistik kesiapan 9 instrumen akreditasi, agregasi bukti otomatis lintas dokumen & persuratan, serta pengelolaan jendela akses Portal Asesor Publik."
        actions={
          canRebuild ? (
            <Button
              size="sm"
              variant="outline"
              disabled={rebuildMutation.isPending}
              onClick={() => void handleRebuild()}
            >
              <RefreshCw className={`h-4 w-4 ${rebuildMutation.isPending ? 'animate-spin' : ''}`} />
              <span>{rebuildMutation.isPending ? 'Menyinkronkan...' : 'Sinkronkan Ulang'}</span>
            </Button>
          ) : null
        }
      />

      {/* Tab Switcher */}
      <SegmentedTabs<BorangTab>
        ariaLabel="Tab Bank Data Borang"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'stats', label: 'Statistik 9 Instrumen', icon: BarChart3 },
          {
            id: 'evidences',
            label: 'Daftar Bukti Borang',
            icon: Archive,
            badge: listQuery.data?.meta?.total ?? 0,
          },
          {
            id: 'assessor',
            label: 'Konfigurasi Portal Asesor',
            icon: KeyRound,
            badge: configs.length,
          },
        ]}
      />

      {feedback ? (
        <AutoAlert
          type={feedback.type === 'ok' ? 'success' : 'error'}
          message={feedback.text}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      {/* Shared Cascading Context Filters for Stats & Evidences */}
      {activeTab !== 'assessor' ? (
        <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card p-3 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Unit:</span>
            <Select
              aria-label="Pilih unit kerja atau program studi"
              className="w-60"
              value={effectiveUnitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                setCriterionId('');
                setPage(1);
              }}
              disabled={accessibleUnits.length <= 1}
            >
              {accessibleUnits.length === 0 ? (
                <option value="">Belum ada unit berinstrumen akreditasi</option>
              ) : null}
              {accessibleUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  [{u.code}] {u.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Instrumen:</span>
            <div
              className={`inline-flex h-9 items-center rounded-md border px-3 text-xs font-semibold ${
                effectiveInstrument
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-warning-border bg-warning-bg text-warning-fg'
              }`}
              title="Instrumen akreditasi otomatis mengikuti unit yang dipilih"
            >
              {effectiveInstrument || 'Belum diatur pada Master Unit'}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Tahun Akademik:</span>
            <Select
              aria-label="Filter tahun akademik"
              className="w-48"
              value={academicYearId}
              onChange={(e) => {
                setAcademicYearId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua Tahun Akademik</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      ) : null}

      {/* ======================== TAB 1: STATISTIK ======================== */}
      {activeTab === 'stats' ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <ShineStatCard>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Total Bukti Eligible</CardDescription>
                <CardTitle className="text-2xl">{stats?.totalEligible ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Dokumen: {stats?.sourceBreakdown.document ?? 0} • SM:{' '}
                {stats?.sourceBreakdown.incoming_letter ?? 0} • SKL:{' '}
                {stats?.sourceBreakdown.outgoing_letter ?? 0}
              </CardContent>
            </ShineStatCard>
            <ShineStatCard
              primaryColor="var(--color-emerald-500)"
              secondaryColor="var(--color-sky-400)"
            >
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Kesiapan Kriteria</CardDescription>
                <CardTitle className="text-2xl">{stats?.readinessPercent ?? 0}%</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {stats?.coveredCriteria ?? 0} dari {stats?.totalCriteria ?? 0} kriteria terisi bukti
              </CardContent>
            </ShineStatCard>
            <ShineStatCard
              primaryColor="var(--color-sky-400)"
              secondaryColor="var(--color-indigo-500)"
            >
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Total Kunjungan Asesor</CardDescription>
                <CardTitle className="text-2xl">{stats?.totalViews ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Tercatat otomatis pada pratinjau portal asesor
              </CardContent>
            </ShineStatCard>
            <ShineStatCard
              primaryColor="var(--color-violet-500)"
              secondaryColor="var(--color-emerald-400)"
            >
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Total Unduhan Asesor</CardDescription>
                <CardTitle className="text-2xl">{stats?.totalDownloads ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Tercatat otomatis + audit trail forensik
              </CardContent>
            </ShineStatCard>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Grafik Kesiapan Bukti per Kriteria Akreditasi</CardTitle>
              <CardDescription className="text-xs">
                Klik kriteria pada tab Daftar Bukti untuk menelusuri seluruh dokumen & surat
                pendukungnya.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {statsQuery.isPending ? (
                <p className="text-xs text-muted-foreground">Menghitung statistik kesiapan...</p>
              ) : !effectiveInstrument ? (
                <p className="text-xs text-warning-fg">
                  Unit ini belum memiliki instrumen akreditasi yang ditetapkan. Atur instrumen pada
                  menu Struktur Unit terlebih dahulu.
                </p>
              ) : !stats || stats.byCriteria.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada kriteria akreditasi terdaftar untuk instrumen{' '}
                  <strong className="text-foreground">{effectiveInstrument}</strong>. Tambahkan
                  melalui menu Tahun &amp; Akreditasi.
                </p>
              ) : (
                <div className="space-y-2">
                  {stats.byCriteria.map((c) => {
                    const widthPct =
                      c.evidenceCount > 0
                        ? Math.max(6, Math.round((c.evidenceCount / maxCritCount) * 100))
                        : 0;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setCriterionId(String(c.id));
                          setPage(1);
                          setActiveTab('evidences');
                        }}
                        className="block w-full space-y-1 rounded-md p-1.5 text-left transition-colors hover:bg-muted/40"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-semibold text-primary">
                              [{c.instrumentSource}] {c.code}
                            </span>{' '}
                            <span className="text-foreground">{c.name}</span>
                          </div>
                          <span className="shrink-0 font-semibold text-foreground">
                            {c.evidenceCount} bukti
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full transition-all ${
                              c.evidenceCount > 0 ? 'bg-primary' : 'bg-transparent'
                            }`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* ======================== TAB 2: DAFTAR BUKTI ======================== */}
      {activeTab === 'evidences' ? (
        <div className="space-y-4">
          <TableFilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Cari judul, nomor referensi, kategori..."
            activeFilterCount={
              (search.trim() ? 1 : 0) +
              (sourceType ? 1 : 0) +
              (criterionId ? 1 : 0) +
              (!onlyEligible ? 1 : 0)
            }
            onReset={() => {
              setSearch('');
              setSourceType('');
              setCriterionId('');
              setOnlyEligible(true);
              setPage(1);
            }}
            resultSummary={evidenceMeta ? `${evidenceMeta.total} bukti` : undefined}
            filterModalTitle="Filter Bukti Borang Akreditasi"
            filterModalDescription="Saring bukti borang berdasarkan sumber naskah, kriteria akreditasi, dan kelayakan asesor."
            filterModalCount={
              (sourceType ? 1 : 0) + (criterionId ? 1 : 0) + (!onlyEligible ? 1 : 0)
            }
            onResetModalFilters={() => {
              setSourceType('');
              setCriterionId('');
              setOnlyEligible(true);
              setPage(1);
            }}
            filterModalContent={
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="filter-borang-source">Sumber Bukti Borang</Label>
                  <Select
                    id="filter-borang-source"
                    value={sourceType}
                    onChange={(e) => {
                      setSourceType(e.target.value as BorangSourceType | '');
                      setPage(1);
                    }}
                  >
                    <option value="">Semua Sumber</option>
                    <option value="document">Dokumen E-Arsip</option>
                    <option value="incoming_letter">Surat Masuk</option>
                    <option value="outgoing_letter">Surat Keluar</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="filter-borang-criterion">Kriteria Akreditasi</Label>
                  <Select
                    id="filter-borang-criterion"
                    value={criterionId}
                    onChange={(e) => {
                      setCriterionId(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Semua Kriteria</option>
                    {criteria.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.instrumentSource}] {c.code} — {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
                    <input
                      type="checkbox"
                      checked={onlyEligible}
                      onChange={(e) => {
                        setOnlyEligible(e.target.checked);
                        setPage(1);
                      }}
                    />
                    <span>Hanya tampilkan bukti yang sudah Eligible untuk Portal Asesor</span>
                  </label>
                </div>
              </div>
            }
          />

          <ServerDataTable
            caption="Tabel Bukti Borang Akreditasi"
            columns={evidenceColumns}
            data={evidenceRows}
            page={evidenceMeta?.page ?? page}
            limit={evidenceMeta?.limit ?? 20}
            total={evidenceMeta?.total ?? evidenceRows.length}
            isLoading={listQuery.isPending}
            emptyMessage='Belum ada bukti borang sesuai filter. Tandai dokumen/surat dengan opsi "Bukti Borang Akreditasi" agar otomatis tersinkronisasi ke sini.'
            onPageChange={setPage}
          />
        </div>
      ) : null}

      {/* ======================== TAB 3: KONFIGURASI PORTAL ASESOR ======================== */}
      {activeTab === 'assessor' ? (
        <div className="space-y-4">
          <FormDialog
            open={editingUnit !== null}
            onOpenChange={(o) => {
              if (!o) setEditingUnit(null);
            }}
            title={
              editingUnit
                ? `Konfigurasi Portal Asesor: [${editingUnit.code}] ${editingUnit.name}`
                : 'Konfigurasi Portal Asesor'
            }
            description="Atur masa aktif (WIB) dan passcode rahasia untuk tim asesor BAN-PT/LAM."
            widthClassName="max-w-3xl"
          >
            {editingUnit ? (
              <div>
                <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-4">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    <span>Aktifkan Portal Asesor Publik untuk Unit Ini</span>
                  </label>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="as-start">Tanggal Mulai Akses</Label>
                      <Input
                        id="as-start"
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="as-end">Tanggal Berakhir Akses</Label>
                      <Input
                        id="as-end"
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="as-pass">
                        {editingUnit.hasPasscode
                          ? 'Ganti Passcode (Kosongkan jika tetap)'
                          : 'Passcode Akses Asesor (Min 4 karakter)'}
                      </Label>
                      <Input
                        id="as-pass"
                        type="text"
                        placeholder={editingUnit.hasPasscode ? '••••••••' : 'Contoh: AKRED2026'}
                        value={passcode}
                        disabled={clearPasscode}
                        onChange={(e) => setPasscode(e.target.value)}
                      />
                      {editingUnit.hasPasscode ? (
                        <label className="flex items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={clearPasscode}
                            onChange={(e) => setClearPasscode(e.target.checked)}
                          />
                          <span>Hapus passcode (buka tanpa sandi)</span>
                        </label>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="as-notes">Catatan / Pengantar untuk Asesor</Label>
                    <textarea
                      id="as-notes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Contoh: Selamat datang Tim Asesor LAM-INFOKOM. Seluruh bukti fisik terverifikasi berada di bawah ini."
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={configureMutation.isPending}>
                      {configureMutation.isPending ? 'Menyimpan...' : 'Simpan Konfigurasi'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingUnit(null)}
                    >
                      Batal
                    </Button>
                  </div>
                </form>
              </div>
            ) : null}
          </FormDialog>

          <div className="space-y-4">
            <TableFilterBar
              searchValue={cfgSearch}
              onSearchChange={(val) => {
                setCfgSearch(val);
                setCfgPage(1);
              }}
              searchPlaceholder="Cari kode/nama unit atau instrumen..."
              activeFilterCount={
                (cfgSearch.trim() ? 1 : 0) + (cfgPortalStatus ? 1 : 0) + (cfgInstrument ? 1 : 0)
              }
              onReset={() => {
                setCfgSearch('');
                setCfgPortalStatus('');
                setCfgInstrument('');
                setCfgPage(1);
              }}
              resultSummary={`${filteredConfigs.length} dari ${configs.length} unit`}
              filterModalTitle="Filter Konfigurasi Portal Asesor"
              filterModalDescription="Saring unit berdasarkan status jendela akses portal dan instrumen akreditasi."
              filterModalCount={(cfgPortalStatus ? 1 : 0) + (cfgInstrument ? 1 : 0)}
              filterModalWidthClassName="max-w-lg"
              onResetModalFilters={() => {
                setCfgPortalStatus('');
                setCfgInstrument('');
                setCfgPage(1);
              }}
              filterModalContent={
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-cfg-status">Status Portal Asesor</Label>
                    <Select
                      id="filter-cfg-status"
                      value={cfgPortalStatus}
                      onChange={(e) => {
                        setCfgPortalStatus(
                          e.target.value as '' | 'active' | 'not_started' | 'expired' | 'disabled',
                        );
                        setCfgPage(1);
                      }}
                    >
                      <option value="">Semua Status Portal</option>
                      <option value="active">Aktif / Terbuka</option>
                      <option value="not_started">Terjadwal</option>
                      <option value="expired">Kedaluwarsa</option>
                      <option value="disabled">Nonaktif</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-cfg-instrument">Instrumen Akreditasi</Label>
                    <Select
                      id="filter-cfg-instrument"
                      value={cfgInstrument}
                      onChange={(e) => {
                        setCfgInstrument(e.target.value);
                        setCfgPage(1);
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
                </div>
              }
            />

            <ServerDataTable
              caption="Tabel Konfigurasi Portal Asesor"
              columns={assessorColumns}
              data={pagedConfigs}
              page={cfgPage}
              limit={cfgPageSize}
              total={filteredConfigs.length}
              isLoading={configsQuery.isPending}
              emptyMessage="Tidak ada konfigurasi unit yang sesuai filter."
              onPageChange={setCfgPage}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
