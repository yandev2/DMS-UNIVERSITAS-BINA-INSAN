import { useMemo, useState, type FormEvent } from 'react';
import {
  ACCREDITATION_INSTRUMENTS,
  createAcademicYearSchema,
  createAccreditationCriterionSchema,
  updateAcademicYearSchema,
  updateAccreditationCriterionSchema,
} from '@dms/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Award, CalendarDays, CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  useAcademicYearsQuery,
  useAccreditationCriteriaQuery,
  useCreateAcademicYearMutation,
  useCreateCriterionMutation,
  useDeleteAcademicYearMutation,
  useDeleteCriterionMutation,
  useUpdateAcademicYearMutation,
  useUpdateCriterionMutation,
} from '../api';

interface YearRow {
  id: number;
  name: string;
  semester: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
}

interface CriterionRow {
  id: number;
  code: string;
  name: string;
  instrumentSource: string;
  description: string | null;
  orderIndex: number;
  isActive: boolean;
}

export function AcademicMasterPage() {
  const meQuery = useCurrentUserQuery();
  const isSuper = Boolean(meQuery.data?.roles.includes('super_admin'));
  const canManageYear =
    isSuper ||
    Boolean(meQuery.data?.permissions.includes('create:academic_year')) ||
    Boolean(meQuery.data?.permissions.includes('update:academic_year'));
  const canDeleteYear =
    isSuper || Boolean(meQuery.data?.permissions.includes('delete:academic_year'));
  const canManageCrit =
    isSuper ||
    Boolean(meQuery.data?.permissions.includes('create:accreditation_criterion')) ||
    Boolean(meQuery.data?.permissions.includes('update:accreditation_criterion'));
  const canDeleteCrit =
    isSuper || Boolean(meQuery.data?.permissions.includes('delete:accreditation_criterion'));

  const [yearSearch, setYearSearch] = useState('');
  const [filterSemester, setFilterSemester] = useState<'' | 'ganjil' | 'genap' | 'pendek'>('');
  const [filterYearStatus, setFilterYearStatus] = useState<'' | 'active' | 'archive'>('');
  const [filterInstrument, setFilterInstrument] = useState('');
  const [critSearch, setCritSearch] = useState('');
  const [filterCritStatus, setFilterCritStatus] = useState<'' | 'active' | 'inactive'>('');

  const yearsQuery = useAcademicYearsQuery();
  const criteriaQuery = useAccreditationCriteriaQuery(filterInstrument || undefined);

  const filteredYears = useMemo(() => {
    const term = yearSearch.trim().toLowerCase();
    return (yearsQuery.data ?? []).filter((y) => {
      if (filterSemester && y.semester !== filterSemester) return false;
      if (filterYearStatus === 'active' && !y.isActive) return false;
      if (filterYearStatus === 'archive' && y.isActive) return false;
      if (term && !y.name.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [yearsQuery.data, yearSearch, filterSemester, filterYearStatus]);

  const filteredCriteria = useMemo(() => {
    const term = critSearch.trim().toLowerCase();
    return (criteriaQuery.data ?? []).filter((c) => {
      if (filterCritStatus === 'active' && !c.isActive) return false;
      if (filterCritStatus === 'inactive' && c.isActive) return false;
      if (
        term &&
        !c.code.toLowerCase().includes(term) &&
        !c.name.toLowerCase().includes(term) &&
        !(c.description ?? '').toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [criteriaQuery.data, critSearch, filterCritStatus]);
  const createYear = useCreateAcademicYearMutation();
  const updateYear = useUpdateAcademicYearMutation();
  const deleteYear = useDeleteAcademicYearMutation();
  const createCriterion = useCreateCriterionMutation();
  const updateCriterion = useUpdateCriterionMutation();
  const deleteCriterion = useDeleteCriterionMutation();

  // Academic Year state
  const [editingYear, setEditingYear] = useState<YearRow | null>(null);
  const [deleteYearTarget, setDeleteYearTarget] = useState<YearRow | null>(null);
  const [yearName, setYearName] = useState('');
  const [semester, setSemester] = useState<'ganjil' | 'genap' | 'pendek'>('ganjil');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [yearActive, setYearActive] = useState(false);
  const [yearError, setYearError] = useState<string | null>(null);
  const [yearFormOpen, setYearFormOpen] = useState(false);
  const [critFormOpen, setCritFormOpen] = useState(false);
  const openCreateYear = () => {
    setEditingYear(null);
    setYearName('');
    setSemester('ganjil');
    setStartDate('');
    setEndDate('');
    setYearActive(false);
    setYearError(null);
    setYearFormOpen(true);
  };
  const openCreateCrit = () => {
    setEditingCrit(null);
    setCritCode('');
    setCritName('');
    setInstrument('BAN-PT');
    setCritOrder(String((criteriaQuery.data?.length ?? 0) + 1));
    setCritDesc('');
    setCritActive(true);
    setCritError(null);
    setCritFormOpen(true);
  };

  // Criterion state
  const [editingCrit, setEditingCrit] = useState<CriterionRow | null>(null);
  const [deleteCritTarget, setDeleteCritTarget] = useState<CriterionRow | null>(null);
  const [critCode, setCritCode] = useState('');
  const [critName, setCritName] = useState('');
  const [instrument, setInstrument] =
    useState<(typeof ACCREDITATION_INSTRUMENTS)[number]>('BAN-PT');
  const [critOrder, setCritOrder] = useState('1');
  const [critDesc, setCritDesc] = useState('');
  const [critActive, setCritActive] = useState(true);
  const [critError, setCritError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [yearPage, setYearPage] = useState(1);
  const [critPage, setCritPage] = useState(1);
  const pageSize = 10;

  const pagedYears = useMemo(
    () => filteredYears.slice((yearPage - 1) * pageSize, yearPage * pageSize),
    [filteredYears, yearPage],
  );
  const pagedCriteria = useMemo(
    () => filteredCriteria.slice((critPage - 1) * pageSize, critPage * pageSize),
    [filteredCriteria, critPage],
  );

  const yearColumns = useMemo<ColumnDef<DmsTableFeatures, YearRow, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Tahun Akademik',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground">{row.original.name}</div>
            <div className="text-[11px] capitalize text-muted-foreground">
              Semester {row.original.semester}
              {row.original.startDate && row.original.endDate
                ? ` • ${row.original.startDate} s.d. ${row.original.endDate}`
                : ''}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.isActive ? 'Aktif' : 'Arsip'}
            tone={row.original.isActive ? 'success' : 'neutral'}
          />
        ),
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => {
          const y = row.original;
          return (
            <TableRowActions
              className="w-full"
              actions={[
                {
                  key: 'activate',
                  label: `Aktifkan ${y.name}`,
                  icon: CheckCircle2,
                  tone: 'success',
                  hidden: !(canManageYear && !y.isActive),
                  onClick: () =>
                    void updateYear
                      .mutateAsync({ id: y.id, input: { isActive: true } })
                      .then(() => {
                        setFeedback(`Tahun akademik ${y.name} diaktifkan.`);
                      }),
                },
                {
                  key: 'edit',
                  label: `Edit ${y.name}`,
                  icon: Pencil,
                  tone: 'primary',
                  hidden: !canManageYear,
                  onClick: () => openEditYear(y),
                },
                {
                  key: 'delete',
                  label: `Hapus ${y.name}`,
                  icon: Trash2,
                  tone: 'danger',
                  hidden: !canDeleteYear,
                  onClick: () => setDeleteYearTarget(y),
                },
              ]}
            />
          );
        },
      },
    ],
    [canManageYear, canDeleteYear, updateYear],
  );

  const critColumns = useMemo<ColumnDef<DmsTableFeatures, CriterionRow, unknown>[]>(
    () => [
      {
        accessorKey: 'instrumentSource',
        header: 'Instrumen',
        cell: ({ row }) => <StatusBadge label={row.original.instrumentSource} tone="info" />,
      },
      {
        accessorKey: 'code',
        header: 'Kriteria',
        cell: ({ row }) => (
          <div className="min-w-0 max-w-[260px]">
            <div className="truncate text-xs font-semibold text-foreground">
              <span className="font-mono text-xs font-semibold text-primary">
                {row.original.code}
              </span>{' '}
              — {row.original.name}
            </div>
            {row.original.description ? (
              <div className="truncate text-[11px] text-muted-foreground">
                {row.original.description}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.isActive ? 'Aktif' : 'Nonaktif'}
            tone={row.original.isActive ? 'success' : 'danger'}
          />
        ),
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => {
          const c = row.original;
          return (
            <TableRowActions
              className="w-full"
              actions={[
                {
                  key: 'edit',
                  label: `Edit kriteria ${c.code}`,
                  icon: Pencil,
                  tone: 'primary',
                  hidden: !canManageCrit,
                  onClick: () => openEditCrit(c),
                },
                {
                  key: 'delete',
                  label: `Hapus kriteria ${c.code}`,
                  icon: Trash2,
                  tone: 'danger',
                  hidden: !canDeleteCrit,
                  onClick: () => setDeleteCritTarget(c),
                },
              ]}
            />
          );
        },
      },
    ],
    [canManageCrit, canDeleteCrit],
  );

  const resetYearForm = () => {
    setYearFormOpen(false);
    setEditingYear(null);
    setYearName('');
    setSemester('ganjil');
    setStartDate('');
    setEndDate('');
    setYearActive(false);
    setYearError(null);
  };

  const openEditYear = (y: YearRow) => {
    setYearFormOpen(true);
    setEditingYear(y);
    setYearName(y.name);
    setSemester((y.semester as 'ganjil' | 'genap' | 'pendek') || 'ganjil');
    setStartDate(y.startDate ?? '');
    setEndDate(y.endDate ?? '');
    setYearActive(y.isActive);
    setYearError(null);
  };

  const handleSubmitYear = async (e: FormEvent) => {
    e.preventDefault();
    setYearError(null);
    const payload = {
      name: yearName.trim(),
      semester,
      startDate: startDate || null,
      endDate: endDate || null,
      isActive: yearActive,
    };

    try {
      if (editingYear) {
        const parsed = updateAcademicYearSchema.safeParse(payload);
        if (!parsed.success) {
          setYearError(
            parsed.error.issues[0]?.message ?? 'Input perubahan tahun akademik tidak valid',
          );
          return;
        }
        await updateYear.mutateAsync({ id: editingYear.id, input: parsed.data });
      } else {
        const parsed = createAcademicYearSchema.safeParse(payload);
        if (!parsed.success) {
          setYearError(parsed.error.issues[0]?.message ?? 'Input tahun akademik tidak valid');
          return;
        }
        await createYear.mutateAsync(parsed.data);
      }
      resetYearForm();
    } catch (err) {
      setYearError(err instanceof Error ? err.message : 'Gagal menyimpan tahun akademik');
    }
  };

  const resetCritForm = () => {
    setCritFormOpen(false);
    setEditingCrit(null);
    setCritCode('');
    setCritName('');
    setInstrument('BAN-PT');
    setCritOrder(String((criteriaQuery.data?.length ?? 0) + 1));
    setCritDesc('');
    setCritActive(true);
    setCritError(null);
  };

  const openEditCrit = (c: CriterionRow) => {
    setCritFormOpen(true);
    setEditingCrit(c);
    setCritCode(c.code);
    setCritName(c.name);
    setInstrument(c.instrumentSource as (typeof ACCREDITATION_INSTRUMENTS)[number]);
    setCritOrder(String(c.orderIndex));
    setCritDesc(c.description ?? '');
    setCritActive(c.isActive);
    setCritError(null);
  };

  const handleSubmitCriterion = async (e: FormEvent) => {
    e.preventDefault();
    setCritError(null);
    const payload = {
      code: critCode.trim(),
      name: critName.trim(),
      instrumentSource: instrument,
      description: critDesc.trim() || null,
      orderIndex: Math.max(1, Number(critOrder) || 1),
      isActive: critActive,
    };

    try {
      if (editingCrit) {
        const parsed = updateAccreditationCriterionSchema.safeParse(payload);
        if (!parsed.success) {
          setCritError(parsed.error.issues[0]?.message ?? 'Input perubahan kriteria tidak valid');
          return;
        }
        await updateCriterion.mutateAsync({ id: editingCrit.id, input: parsed.data });
      } else {
        const parsed = createAccreditationCriterionSchema.safeParse(payload);
        if (!parsed.success) {
          setCritError(parsed.error.issues[0]?.message ?? 'Input kriteria tidak valid');
          return;
        }
        await createCriterion.mutateAsync(parsed.data);
      }
      resetCritForm();
    } catch (err) {
      setCritError(err instanceof Error ? err.message : 'Gagal menyimpan kriteria akreditasi');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Tahun Akademik & Kriteria Akreditasi"
        description="Kelola penuh periode akademik aktif serta standar 9 instrumen akreditasi (BAN-PT, LAM-INFOKOM, LAMEMBA, dll.)."
      />

      {feedback ? (
        <AutoAlert type="success" message={feedback} onClose={() => setFeedback(null)} />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ======================== TAHUN AKADEMIK ======================== */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              Tahun Akademik
            </CardTitle>
            <CardDescription>Tambah, ubah, aktifkan, atau hapus semester akademik.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canManageYear ? (
              <div className="flex justify-end">
                <Button size="sm" onClick={openCreateYear}>
                  <Plus className="h-4 w-4" />
                  Tambah Tahun Akademik
                </Button>
              </div>
            ) : null}
            <FormDialog
              open={yearFormOpen}
              onOpenChange={(o) => {
                if (!o) resetYearForm();
              }}
              title={
                editingYear ? `Edit Tahun Akademik: ${editingYear.name}` : 'Tambah Tahun Akademik'
              }
              widthClassName="max-w-xl"
            >
              <form onSubmit={(e) => void handleSubmitYear(e)} className="space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    placeholder="2026/2027 Genap"
                    value={yearName}
                    onChange={(e) => setYearName(e.target.value)}
                    required
                  />
                  <Select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value as 'ganjil' | 'genap' | 'pendek')}
                  >
                    <option value="ganjil">Ganjil</option>
                    <option value="genap">Genap</option>
                    <option value="pendek">Pendek</option>
                  </Select>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-0.5">
                    <Label htmlFor="ay-start" className="text-[11px]">
                      Tanggal Mulai
                    </Label>
                    <Input
                      id="ay-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-0.5">
                    <Label htmlFor="ay-end" className="text-[11px]">
                      Tanggal Selesai
                    </Label>
                    <Input
                      id="ay-end"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={yearActive}
                      onChange={(e) => setYearActive(e.target.checked)}
                    />
                    <span>Jadikan Tahun Akademik Aktif</span>
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createYear.isPending || updateYear.isPending}
                  >
                    {editingYear ? (
                      <Pencil className="h-3.5 w-3.5" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>{editingYear ? 'Simpan Perubahan' : 'Tambah'}</span>
                  </Button>
                </div>
                {yearError ? <p className="text-xs text-destructive">{yearError}</p> : null}
              </form>
            </FormDialog>

            {deleteYear.isError ? (
              <AutoAlert
                type="error"
                message={deleteYear.error.message}
                onClose={() => deleteYear.reset()}
              />
            ) : null}

            <TableFilterBar
              searchValue={yearSearch}
              onSearchChange={(val) => {
                setYearSearch(val);
                setYearPage(1);
              }}
              searchPlaceholder="Cari tahun (mis. 2025/2026)..."
              activeFilterCount={
                (yearSearch.trim() ? 1 : 0) + (filterSemester ? 1 : 0) + (filterYearStatus ? 1 : 0)
              }
              onReset={() => {
                setYearSearch('');
                setFilterSemester('');
                setFilterYearStatus('');
                setYearPage(1);
              }}
              filterModalTitle="Filter Tahun Akademik"
              filterModalDescription="Saring daftar tahun akademik berdasarkan semester dan status aktif."
              filterModalCount={(filterSemester ? 1 : 0) + (filterYearStatus ? 1 : 0)}
              filterModalWidthClassName="max-w-md"
              onResetModalFilters={() => {
                setFilterSemester('');
                setFilterYearStatus('');
                setYearPage(1);
              }}
              filterModalContent={
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-year-semester">Semester</Label>
                    <Select
                      id="filter-year-semester"
                      value={filterSemester}
                      onChange={(e) => {
                        setFilterSemester(e.target.value as '' | 'ganjil' | 'genap' | 'pendek');
                        setYearPage(1);
                      }}
                    >
                      <option value="">Semua Semester</option>
                      <option value="ganjil">Ganjil</option>
                      <option value="genap">Genap</option>
                      <option value="pendek">Pendek</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-year-status">Status</Label>
                    <Select
                      id="filter-year-status"
                      value={filterYearStatus}
                      onChange={(e) => {
                        setFilterYearStatus(e.target.value as '' | 'active' | 'archive');
                        setYearPage(1);
                      }}
                    >
                      <option value="">Semua Status</option>
                      <option value="active">Aktif</option>
                      <option value="archive">Arsip</option>
                    </Select>
                  </div>
                </div>
              }
            />

            <ServerDataTable
              caption="Tabel Tahun Akademik UNIVBI"
              columns={yearColumns}
              data={pagedYears}
              page={yearPage}
              limit={pageSize}
              total={filteredYears.length}
              isLoading={yearsQuery.isPending}
              emptyMessage="Tidak ada tahun akademik yang sesuai filter."
              onPageChange={setYearPage}
            />
          </CardContent>
        </Card>

        {/* ======================== KRITERIA AKREDITASI ======================== */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Award className="h-4 w-4 text-primary" />
              Kriteria Akreditasi Multi-Instrumen
            </CardTitle>
            <CardDescription>Referensi pemetaan bukti borang unit & prodi.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canManageCrit ? (
              <div className="flex justify-end">
                <Button size="sm" onClick={openCreateCrit}>
                  <Plus className="h-4 w-4" />
                  Tambah Kriteria Akreditasi
                </Button>
              </div>
            ) : null}
            <FormDialog
              open={critFormOpen}
              onOpenChange={(o) => {
                if (!o) resetCritForm();
              }}
              title={
                editingCrit ? `Edit Kriteria: ${editingCrit.code}` : 'Tambah Kriteria Akreditasi'
              }
              widthClassName="max-w-xl"
            >
              <form onSubmit={(e) => void handleSubmitCriterion(e)} className="space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="crit-code" className="text-[11px]">
                      Kode *
                    </Label>
                    <Input
                      id="crit-code"
                      placeholder="K1 / C.1"
                      value={critCode}
                      onChange={(e) => setCritCode(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-0.5">
                    <Label htmlFor="crit-inst" className="text-[11px]">
                      Instrumen *
                    </Label>
                    <Select
                      id="crit-inst"
                      value={instrument}
                      onChange={(e) =>
                        setInstrument(e.target.value as (typeof ACCREDITATION_INSTRUMENTS)[number])
                      }
                    >
                      {ACCREDITATION_INSTRUMENTS.map((inst) => (
                        <option key={inst} value={inst}>
                          {inst}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-0.5">
                    <Label htmlFor="crit-order" className="text-[11px]">
                      Urutan
                    </Label>
                    <Input
                      id="crit-order"
                      type="number"
                      min={1}
                      value={critOrder}
                      onChange={(e) => setCritOrder(e.target.value)}
                    />
                  </div>
                </div>
                <Input
                  placeholder="Nama kriteria (mis. Visi, Misi, Tujuan dan Strategi) *"
                  value={critName}
                  onChange={(e) => setCritName(e.target.value)}
                  required
                />
                <Input
                  placeholder="Deskripsi singkat (opsional)"
                  value={critDesc}
                  onChange={(e) => setCritDesc(e.target.value)}
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={critActive}
                      onChange={(e) => setCritActive(e.target.checked)}
                    />
                    <span>Aktif</span>
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createCriterion.isPending || updateCriterion.isPending}
                  >
                    {editingCrit ? (
                      <Pencil className="h-3.5 w-3.5" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>{editingCrit ? 'Simpan Perubahan' : 'Tambah'}</span>
                  </Button>
                </div>
                {critError ? <p className="text-xs text-destructive">{critError}</p> : null}
              </form>
            </FormDialog>

            <TableFilterBar
              searchValue={critSearch}
              onSearchChange={(val) => {
                setCritSearch(val);
                setCritPage(1);
              }}
              searchPlaceholder="Cari kode atau nama kriteria..."
              activeFilterCount={
                (critSearch.trim() ? 1 : 0) +
                (filterInstrument ? 1 : 0) +
                (filterCritStatus ? 1 : 0)
              }
              onReset={() => {
                setCritSearch('');
                setFilterInstrument('');
                setFilterCritStatus('');
                setCritPage(1);
              }}
              filterModalTitle="Filter Kriteria Akreditasi"
              filterModalDescription="Saring daftar kriteria berdasarkan instrumen akreditasi dan status aktif."
              filterModalCount={(filterInstrument ? 1 : 0) + (filterCritStatus ? 1 : 0)}
              filterModalWidthClassName="max-w-md"
              onResetModalFilters={() => {
                setFilterInstrument('');
                setFilterCritStatus('');
                setCritPage(1);
              }}
              filterModalContent={
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-crit-instrument">Instrumen Akreditasi</Label>
                    <Select
                      id="filter-crit-instrument"
                      value={filterInstrument}
                      onChange={(e) => {
                        setFilterInstrument(e.target.value);
                        setCritPage(1);
                      }}
                    >
                      <option value="">Semua Instrumen (9)</option>
                      {ACCREDITATION_INSTRUMENTS.map((inst) => (
                        <option key={inst} value={inst}>
                          {inst}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-crit-status">Status Kriteria</Label>
                    <Select
                      id="filter-crit-status"
                      value={filterCritStatus}
                      onChange={(e) => {
                        setFilterCritStatus(e.target.value as '' | 'active' | 'inactive');
                        setCritPage(1);
                      }}
                    >
                      <option value="">Semua Status</option>
                      <option value="active">Aktif</option>
                      <option value="inactive">Nonaktif</option>
                    </Select>
                  </div>
                </div>
              }
            />

            {deleteCriterion.isError ? (
              <AutoAlert
                type="error"
                message={deleteCriterion.error.message}
                onClose={() => deleteCriterion.reset()}
              />
            ) : null}

            <ServerDataTable
              caption="Tabel Kriteria Akreditasi Multi-Instrumen"
              columns={critColumns}
              data={pagedCriteria}
              page={critPage}
              limit={pageSize}
              total={filteredCriteria.length}
              isLoading={criteriaQuery.isPending}
              emptyMessage="Tidak ada kriteria akreditasi yang sesuai filter."
              onPageChange={setCritPage}
            />
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={deleteYearTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteYearTarget(null);
        }}
        title={`Hapus Tahun Akademik ${deleteYearTarget?.name ?? ''}?`}
        description="Tahun akademik yang masih direferensikan oleh dokumen/surat aktif akan dijaga oleh database."
        confirmLabel="Hapus"
        destructive
        isLoading={deleteYear.isPending}
        onConfirm={async () => {
          if (!deleteYearTarget) return;
          try {
            await deleteYear.mutateAsync(deleteYearTarget.id);
          } finally {
            setDeleteYearTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={deleteCritTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteCritTarget(null);
        }}
        title={`Hapus Kriteria ${deleteCritTarget?.code ?? ''}?`}
        description="Kriteria akreditasi yang dipilih akan dihapus permanen dari daftar referensi."
        confirmLabel="Hapus Kriteria"
        destructive
        isLoading={deleteCriterion.isPending}
        onConfirm={async () => {
          if (!deleteCritTarget) return;
          try {
            await deleteCriterion.mutateAsync(deleteCritTarget.id);
          } finally {
            setDeleteCritTarget(null);
          }
        }}
      />
    </div>
  );
}
