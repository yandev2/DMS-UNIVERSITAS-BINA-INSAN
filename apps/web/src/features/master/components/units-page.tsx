import { useMemo, useState, type FormEvent } from 'react';
import {
  ACCREDITATION_BODIES,
  ACCREDITATION_GRADES,
  ACCREDITATION_INSTRUMENT_LABELS,
  ACCREDITATION_INSTRUMENTS,
  CATEGORY_DOMAINS,
  createUnitSchema,
  DEGREE_LEVELS,
  UNIT_TYPES,
  updateUnitSchema,
} from '@dms/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { GraduationCap, Network, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { StatusBadge } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  useCreateUnitMutation,
  useDeleteUnitMutation,
  useUnitsQuery,
  useUpdateUnitMutation,
} from '../api';

interface UnitTableRow extends Record<string, unknown> {
  id: number;
  code: string;
  name: string;
  type: string;
  degreeLevel: string | null;
  parentId: number | null;
  materializedPath: string;
  primaryDomain: string | null;
  accreditationInstrument: string | null;
  accreditationGrade: string | null;
  accreditationBody: string | null;
  accreditationSkNumber: string | null;
  accreditationExpiredDate: string | null;
  isAssessorAccessActive: boolean;
  description: string | null;
  isActive: boolean;
}

function getTodayDateWib(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatShortDateId(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function UnitsPage() {
  const meQuery = useCurrentUserQuery();
  const isSuper = Boolean(meQuery.data?.roles.includes('super_admin'));
  const canCreate = isSuper || Boolean(meQuery.data?.permissions.includes('create:unit'));
  const canUpdate = isSuper || Boolean(meQuery.data?.permissions.includes('update:unit'));
  const canDelete = isSuper || Boolean(meQuery.data?.permissions.includes('delete:unit'));

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterDomain, setFilterDomain] = useState('');
  const [filterInstrument, setFilterInstrument] = useState('');
  const [filterStatus, setFilterStatus] = useState<'' | 'active' | 'inactive'>('');
  const [showForm, setShowForm] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitTableRow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UnitTableRow | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<(typeof UNIT_TYPES)[number]>('prodi');
  const [degreeLevel, setDegreeLevel] = useState('');
  const [parentId, setParentId] = useState('');
  const [primaryDomain, setPrimaryDomain] = useState<(typeof CATEGORY_DOMAINS)[number]>('academic');
  const [accreditationInstrument, setAccreditationInstrument] = useState('');
  const [accreditationGrade, setAccreditationGrade] = useState('');
  const [accreditationBody, setAccreditationBody] = useState('');
  const [accreditationSkNumber, setAccreditationSkNumber] = useState('');
  const [accreditationExpiredDate, setAccreditationExpiredDate] = useState('');
  const [isAssessorAccessActive, setIsAssessorAccessActive] = useState(false);
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  const todayWib = getTodayDateWib();

  const unitsQuery = useUnitsQuery(search.trim() || undefined);
  const allUnitsQuery = useUnitsQuery();
  const createUnit = useCreateUnitMutation();
  const updateUnit = useUpdateUnitMutation();
  const deleteUnit = useDeleteUnitMutation();

  const rows: UnitTableRow[] = useMemo(
    () =>
      (unitsQuery.data ?? [])
        .map((u) => ({
          id: u.id,
          code: u.code,
          name: u.name,
          type: u.type,
          degreeLevel: u.degreeLevel,
          parentId: u.parentId,
          materializedPath: u.materializedPath,
          primaryDomain: u.primaryDomain,
          accreditationInstrument: u.accreditationInstrument,
          accreditationGrade: u.accreditationGrade,
          accreditationBody: u.accreditationBody,
          accreditationSkNumber: u.accreditationSkNumber,
          accreditationExpiredDate: u.accreditationExpiredDate,
          isAssessorAccessActive: u.isAssessorAccessActive,
          description: u.description,
          isActive: u.isActive,
        }))
        .filter((u) => {
          if (filterType && u.type !== filterType) return false;
          if (filterDomain && u.primaryDomain !== filterDomain) return false;
          if (filterInstrument && u.accreditationInstrument !== filterInstrument) return false;
          if (filterStatus === 'active' && !u.isActive) return false;
          if (filterStatus === 'inactive' && u.isActive) return false;
          return true;
        }),
    [unitsQuery.data, filterType, filterDomain, filterInstrument, filterStatus],
  );

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (filterType ? 1 : 0) +
    (filterDomain ? 1 : 0) +
    (filterInstrument ? 1 : 0) +
    (filterStatus ? 1 : 0);

  const resetFilters = () => {
    setSearch('');
    setFilterType('');
    setFilterDomain('');
    setFilterInstrument('');
    setFilterStatus('');
  };

  const allUnits = allUnitsQuery.data ?? [];

  const resetForm = () => {
    setEditingUnit(null);
    setCode('');
    setName('');
    setType('prodi');
    setDegreeLevel('');
    setParentId('');
    setPrimaryDomain('academic');
    setAccreditationInstrument('');
    setAccreditationGrade('');
    setAccreditationBody('');
    setAccreditationSkNumber('');
    setAccreditationExpiredDate('');
    setIsAssessorAccessActive(false);
    setDescription('');
    setIsActive(true);
    setFormError(null);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (unit: UnitTableRow) => {
    setEditingUnit(unit);
    setCode(unit.code);
    setName(unit.name);
    setType(unit.type as (typeof UNIT_TYPES)[number]);
    setDegreeLevel(unit.degreeLevel ?? '');
    setParentId(unit.parentId ? String(unit.parentId) : '');
    setPrimaryDomain((unit.primaryDomain as (typeof CATEGORY_DOMAINS)[number]) ?? 'general');
    setAccreditationInstrument(unit.accreditationInstrument ?? '');
    setAccreditationGrade(unit.accreditationGrade ?? '');
    setAccreditationBody(unit.accreditationBody ?? '');
    setAccreditationSkNumber(unit.accreditationSkNumber ?? '');
    setAccreditationExpiredDate(unit.accreditationExpiredDate ?? '');
    setIsAssessorAccessActive(unit.isAssessorAccessActive);
    setDescription(unit.description ?? '');
    setIsActive(unit.isActive);
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    const payload = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      type,
      degreeLevel: degreeLevel ? (degreeLevel as (typeof DEGREE_LEVELS)[number]) : null,
      parentId: parentId ? Number(parentId) : null,
      primaryDomain,
      accreditationInstrument: accreditationInstrument
        ? (accreditationInstrument as (typeof ACCREDITATION_INSTRUMENTS)[number])
        : null,
      accreditationGrade: accreditationGrade.trim() || null,
      accreditationBody: accreditationBody.trim() || null,
      accreditationSkNumber: accreditationSkNumber.trim() || null,
      accreditationExpiredDate: accreditationExpiredDate.trim() || null,
      isAssessorAccessActive,
      description: description.trim() || null,
      isActive,
    };

    try {
      if (editingUnit) {
        const parsed = updateUnitSchema.safeParse(payload);
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input perubahan unit tidak valid');
          return;
        }
        await updateUnit.mutateAsync({ id: editingUnit.id, input: parsed.data });
        setFeedback(`Unit ${payload.code} berhasil diperbarui.`);
      } else {
        const parsed = createUnitSchema.safeParse(payload);
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input unit tidak valid');
          return;
        }
        await createUnit.mutateAsync(parsed.data);
        setFeedback(`Unit ${payload.code} berhasil ditambahkan.`);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data unit');
    }
  };

  const columns: ColumnDef<DmsTableFeatures, UnitTableRow, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Kode',
      cell: ({ row }) => {
        const depth = Math.max(0, row.original.materializedPath.split('.').length - 1);
        return (
          <div
            style={{ paddingLeft: `${depth * 14}px` }}
            className="font-mono text-xs font-semibold"
          >
            {depth > 0 ? '└─ ' : ''}
            {row.original.code}
          </div>
        );
      },
    },
    {
      accessorKey: 'name',
      header: 'Nama Unit & Garis Komando',
      cell: ({ row }) => (
        <div>
          <div className="text-xs font-semibold text-foreground">
            {row.original.name}
            {!row.original.isActive ? (
              <span className="ml-2 text-[11px] text-destructive">(Nonaktif)</span>
            ) : null}
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {row.original.materializedPath}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'type',
      header: 'Tipe',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge label={row.original.type} tone="neutral" />
          {row.original.degreeLevel ? (
            <StatusBadge label={row.original.degreeLevel} tone="info" />
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: 'primaryDomain',
      header: 'Domain Utama',
      cell: ({ row }) =>
        row.original.primaryDomain ? (
          <StatusBadge label={row.original.primaryDomain} tone="info" />
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        ),
    },
    {
      accessorKey: 'accreditationInstrument',
      header: 'Akreditasi',
      cell: ({ row }) => {
        const grade = row.original.accreditationGrade?.trim();
        const exp = row.original.accreditationExpiredDate;
        const isExpired = Boolean(exp && exp < todayWib);
        const isPublicValid = Boolean(row.original.isActive && grade && exp && exp >= todayWib);
        const labelMeta = [
          row.original.accreditationBody ?? row.original.accreditationInstrument,
          exp ? `s.d. ${formatShortDateId(exp)}` : null,
        ]
          .filter(Boolean)
          .join(' • ');

        return (
          <div className="max-w-[220px] space-y-0.5">
            {grade ? (
              <div className="flex items-center gap-1 whitespace-nowrap">
                <StatusBadge
                  label={grade}
                  tone={isExpired ? 'danger' : isPublicValid ? 'success' : 'warning'}
                />
                {isExpired ? <StatusBadge label="Kedaluwarsa" tone="danger" /> : null}
              </div>
            ) : (
              <div className="truncate text-[11px] text-muted-foreground">
                {row.original.accreditationInstrument ?? '-'}
              </div>
            )}
            {labelMeta ? (
              <div className="truncate text-[11px] text-muted-foreground" title={labelMeta}>
                {labelMeta}
              </div>
            ) : null}
          </div>
        );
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
              key: 'edit',
              label: `Ubah unit ${row.original.name}`,
              icon: Pencil,
              tone: 'primary',
              hidden: !canUpdate,
              onClick: () => openEditForm(row.original),
            },
            {
              key: 'delete',
              label: `Hapus unit ${row.original.name}`,
              icon: Trash2,
              tone: 'danger',
              hidden: !canDelete,
              onClick: () => setDeleteTarget(row.original),
            },
          ]}
        />
      ),
    },
  ];

  const isSaving = createUnit.isPending || updateUnit.isPending;

  const trimmedFormGrade = accreditationGrade.trim();
  const trimmedFormExp = accreditationExpiredDate.trim();
  const formAccredStatus: { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } =
    !isActive
      ? { label: 'Unit Nonaktif — Tidak Tampil di Publik', tone: 'neutral' }
      : trimmedFormExp && trimmedFormExp < todayWib
        ? { label: 'Kedaluwarsa — Tidak Tampil di Publik', tone: 'danger' }
        : trimmedFormGrade && trimmedFormExp && trimmedFormExp >= todayWib
          ? { label: 'Aktif & Tampil di Halaman Publik', tone: 'success' }
          : trimmedFormGrade || trimmedFormExp
            ? { label: 'Lengkapi Peringkat & Masa Berlaku agar Tampil di Publik', tone: 'warning' }
            : { label: 'Belum Diisi (Tidak Tampil di Etalase)', tone: 'neutral' };

  const gradeOptions =
    trimmedFormGrade && !(ACCREDITATION_GRADES as readonly string[]).includes(trimmedFormGrade)
      ? [trimmedFormGrade, ...ACCREDITATION_GRADES]
      : [...ACCREDITATION_GRADES];

  const bodyOptions =
    accreditationBody.trim() &&
    !(ACCREDITATION_BODIES as readonly string[]).includes(accreditationBody.trim())
      ? [accreditationBody.trim(), ...ACCREDITATION_BODIES]
      : [...ACCREDITATION_BODIES];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Struktur Organisasi & Unit Tree"
        description="Kelola hierarki unit resmi UNIVBI berbasis Garis Komando (materialized_path) dan Domain Kewenangan."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/admin/units/hierarchy">
              <Button variant="outline" size="sm">
                <Network className="h-4 w-4" />
                Visualisasi Hirarki
              </Button>
            </Link>
            {canCreate ? (
              <Button size="sm" onClick={openCreateForm}>
                <Plus />
                Tambah Unit
              </Button>
            ) : null}
          </div>
        }
      />

      {feedback ? (
        <AutoAlert type="success" message={feedback} onClose={() => setFeedback(null)} />
      ) : null}

      <FormDialog
        open={showForm}
        onOpenChange={(o) => {
          if (!o) {
            resetForm();
            setShowForm(false);
          }
        }}
        title={
          editingUnit
            ? `Edit Unit: ${editingUnit.code} — ${editingUnit.name}`
            : 'Tambah Unit Kerja Baru'
        }
        widthClassName="max-w-5xl"
      >
        <div>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {/* Bagian 1: Identitas & Hirarki Unit */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="unit-code">Kode Unit *</Label>
                <Input
                  id="unit-code"
                  placeholder="MIS: UPT-BARU"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1 lg:col-span-2">
                <Label htmlFor="unit-name">Nama Unit *</Label>
                <Input
                  id="unit-name"
                  placeholder="Nama lengkap unit kerja"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="unit-type">Tipe *</Label>
                <Select
                  id="unit-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as (typeof UNIT_TYPES)[number])}
                >
                  {UNIT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="unit-parent">Induk (Komando)</Label>
                <Select
                  id="unit-parent"
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                >
                  <option value="">(Root / Tanpa Induk)</option>
                  {allUnits
                    .filter((u) => u.id !== editingUnit?.id)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} — {u.name}
                      </option>
                    ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="unit-domain">Domain Utama</Label>
                <Select
                  id="unit-domain"
                  value={primaryDomain}
                  onChange={(e) =>
                    setPrimaryDomain(e.target.value as (typeof CATEGORY_DOMAINS)[number])
                  }
                >
                  {CATEGORY_DOMAINS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="unit-degree">Jenjang (Khusus Prodi)</Label>
                <Select
                  id="unit-degree"
                  value={degreeLevel}
                  onChange={(e) => setDegreeLevel(e.target.value)}
                >
                  <option value="">-- Tidak ada --</option>
                  {DEGREE_LEVELS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-end pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  <span>Unit Aktif</span>
                </label>
              </div>
              <div className="space-y-1 sm:col-span-2 lg:col-span-4">
                <Label htmlFor="unit-desc">Deskripsi</Label>
                <Input
                  id="unit-desc"
                  placeholder="Keterangan singkat unit"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            {/* Bagian 2: Informasi Status Akreditasi (BAN-PT / LAM) */}
            <div className="rounded-xl border border-border bg-muted/15 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-3">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                    <GraduationCap className="h-4 w-4" />
                  </span>
                  <div className="space-y-0.5">
                    <h3 className="text-xs font-semibold text-foreground">
                      Informasi Status Akreditasi (BAN-PT / LAM)
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Data peringkat, lembaga penilai, nomor SK, dan masa kedaluwarsa akreditasi
                      institusi atau prodi.
                    </p>
                  </div>
                </div>
                <StatusBadge label={formAccredStatus.label} tone={formAccredStatus.tone} />
              </div>

              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="unit-grade">Peringkat Akreditasi</Label>
                  <Select
                    id="unit-grade"
                    value={accreditationGrade}
                    onChange={(e) => setAccreditationGrade(e.target.value)}
                  >
                    <option value="">Pilih salah satu opsi</option>
                    {gradeOptions.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="unit-body">Lembaga Akreditasi</Label>
                  <Select
                    id="unit-body"
                    value={accreditationBody}
                    onChange={(e) => setAccreditationBody(e.target.value)}
                  >
                    <option value="">Pilih lembaga akreditasi</option>
                    {bodyOptions.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="unit-inst">Standar Instrumen Kriteria Borang</Label>
                  <Select
                    id="unit-inst"
                    value={accreditationInstrument}
                    onChange={(e) => setAccreditationInstrument(e.target.value)}
                  >
                    <option value="">-- Pilih instrumen borang --</option>
                    {ACCREDITATION_INSTRUMENTS.map((inst) => (
                      <option key={inst} value={inst}>
                        {ACCREDITATION_INSTRUMENT_LABELS[inst] ?? inst}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="unit-sk">Nomor SK Sertifikat Akreditasi</Label>
                  <Input
                    id="unit-sk"
                    placeholder="Contoh: 1234/SK/BAN-PT/Akred/S/XI/2024"
                    value={accreditationSkNumber}
                    onChange={(e) => setAccreditationSkNumber(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="unit-accred-exp">Masa Berlaku Akreditasi Sampai</Label>
                  <Input
                    id="unit-accred-exp"
                    type="date"
                    value={accreditationExpiredDate}
                    onChange={(e) => setAccreditationExpiredDate(e.target.value)}
                  />
                  <p className="text-[10.5px] text-muted-foreground">
                    Unit tampil di halaman publik selama peringkat diisi dan tanggal ini masih
                    berlaku (≥ hari ini WIB).
                  </p>
                </div>

                <div className="flex items-start gap-3 rounded-lg border border-border/70 bg-background/60 p-3 sm:col-span-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAssessorAccessActive}
                    aria-label="Buka Akses Dokumen untuk Asesor Eksternal"
                    onClick={() => setIsAssessorAccessActive((prev) => !prev)}
                    className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isAssessorAccessActive
                        ? 'border-primary bg-primary'
                        : 'border-border bg-muted'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        isAssessorAccessActive ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-foreground">
                      Buka Akses Dokumen untuk Asesor Eksternal
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Aktifkan agar tautan publik dokumen borang dapat diakses asesor BAN-PT/LAM
                      selama masa penilaian. Matikan untuk mengunci akses setelah penilaian selesai.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {formError ? (
              <AutoAlert
                type="error"
                message={formError}
                durationMs={0}
                onClose={() => setFormError(null)}
              />
            ) : null}

            <div className="flex items-center gap-2 border-t border-border/70 pt-3">
              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving
                  ? 'Menyimpan...'
                  : editingUnit
                    ? 'Simpan Perubahan Unit'
                    : 'Simpan Unit Baru'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
              >
                Batal
              </Button>
            </div>
          </form>
        </div>
      </FormDialog>

      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama atau kode unit..."
        activeFilterCount={activeFilterCount}
        onReset={resetFilters}
        resultSummary={`${rows.length} dari ${allUnits.length} unit`}
        filterModalTitle="Filter Struktur Unit"
        filterModalDescription="Saring daftar unit kerja berdasarkan tipe, domain utama, instrumen akreditasi, dan status aktif."
        filterModalCount={
          (filterType ? 1 : 0) +
          (filterDomain ? 1 : 0) +
          (filterInstrument ? 1 : 0) +
          (filterStatus ? 1 : 0)
        }
        onResetModalFilters={() => {
          setFilterType('');
          setFilterDomain('');
          setFilterInstrument('');
          setFilterStatus('');
        }}
        filterModalContent={
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="filter-unit-type">Tipe Unit</Label>
              <Select
                id="filter-unit-type"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
              >
                <option value="">Semua Tipe</option>
                {UNIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-unit-domain">Domain Utama</Label>
              <Select
                id="filter-unit-domain"
                value={filterDomain}
                onChange={(e) => setFilterDomain(e.target.value)}
              >
                <option value="">Semua Domain</option>
                {CATEGORY_DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-unit-instrument">Instrumen Akreditasi</Label>
              <Select
                id="filter-unit-instrument"
                value={filterInstrument}
                onChange={(e) => setFilterInstrument(e.target.value)}
              >
                <option value="">Semua Instrumen</option>
                {ACCREDITATION_INSTRUMENTS.map((inst) => (
                  <option key={inst} value={inst}>
                    {inst}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-unit-status">Status Unit</Label>
              <Select
                id="filter-unit-status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as '' | 'active' | 'inactive')}
              >
                <option value="">Semua Status</option>
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </Select>
            </div>
          </div>
        }
      />

      {deleteUnit.isError ? (
        <AutoAlert
          type="error"
          message={deleteUnit.error.message}
          onClose={() => deleteUnit.reset()}
        />
      ) : null}

      <ServerDataTable
        caption="Tabel Struktur Organisasi Unit UNIVBI"
        columns={columns}
        data={rows}
        page={1}
        limit={100}
        total={rows.length}
        isLoading={unitsQuery.isPending}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Hapus Unit ${deleteTarget?.code ?? ''}?`}
        description="DeletionGuard akan menolak penghapusan jika unit masih memiliki sub-unit, pegawai, dokumen, surat, atau berita."
        confirmLabel="Hapus Unit"
        destructive
        isLoading={deleteUnit.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteUnit.mutateAsync(deleteTarget.id);
            setFeedback(`Unit ${deleteTarget.code} berhasil dihapus.`);
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
