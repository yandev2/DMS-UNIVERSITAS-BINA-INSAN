import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  APPROVER_ROLES,
  CATEGORY_DOMAINS,
  createDocumentCategorySchema,
  DEFAULT_NUMBER_FORMAT,
  STAMPING_POSITIONS,
  updateDocumentCategorySchema,
  VISIBILITY_LEVELS,
  type ApproverRole,
  type CategoryDomain,
  type StampingPosition,
  type VisibilityLevel,
} from '@dms/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowRight, Pencil, Plus, Trash2 } from 'lucide-react';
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
  useCreateDocumentCategoryMutation,
  useDeleteDocumentCategoryMutation,
  useDocumentCategoriesQuery,
  useUnitsQuery,
  useUpdateDocumentCategoryMutation,
} from '../api';
import { NumberFormatGuide } from './number-format-guide';

interface FlowDraft {
  approverRole: ApproverRole;
  stepLabel: string;
  isMandatory: boolean;
}

interface CategoryRow extends Record<string, unknown> {
  id: number;
  name: string;
  slug: string;
  code: string;
  domain: string;
  numberFormat: string;
  requiresApproval: boolean;
  allowManualNumber: boolean;
  requiresWetSignature: boolean;
  hasExpiry: boolean;
  defaultVisibility: string;
  stampPosition: string;
  description: string | null;
  isActive: boolean;
  allowedUnitIds: number[];
  approvalFlows: Array<{
    id: number;
    stepOrder: number;
    approverRole: string;
    stepLabel: string | null;
    isMandatory: boolean;
  }>;
}

function toSlug(val: string): string {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function CategoriesPage() {
  const meQuery = useCurrentUserQuery();
  const isSuper = Boolean(meQuery.data?.roles.includes('super_admin'));
  const canCreate =
    isSuper || Boolean(meQuery.data?.permissions.includes('create:document_category'));
  const canUpdate =
    isSuper || Boolean(meQuery.data?.permissions.includes('update:document_category'));
  const canDelete =
    isSuper || Boolean(meQuery.data?.permissions.includes('delete:document_category'));

  const categoriesQuery = useDocumentCategoriesQuery();
  const unitsQuery = useUnitsQuery();
  const createCategory = useCreateDocumentCategoryMutation();
  const updateCategory = useUpdateDocumentCategoryMutation();
  const deleteCategory = useDeleteDocumentCategoryMutation();

  const categories: CategoryRow[] = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  );
  const allUnits = unitsQuery.data ?? [];

  const [catSearch, setCatSearch] = useState('');
  const [filterDomain, setFilterDomain] = useState('');
  const [filterApproval, setFilterApproval] = useState<'' | 'yes' | 'no'>('');
  const [filterWet, setFilterWet] = useState<'' | 'yes' | 'no'>('');
  const [filterStatus, setFilterStatus] = useState<'' | 'active' | 'inactive'>('');

  const filteredCategories = useMemo(() => {
    const term = catSearch.trim().toLowerCase();
    return categories.filter((cat) => {
      if (filterDomain && cat.domain !== filterDomain) return false;
      if (filterApproval === 'yes' && !cat.requiresApproval && cat.approvalFlows.length === 0) {
        return false;
      }
      if (filterApproval === 'no' && (cat.requiresApproval || cat.approvalFlows.length > 0)) {
        return false;
      }
      if (filterWet === 'yes' && !cat.requiresWetSignature) return false;
      if (filterWet === 'no' && cat.requiresWetSignature) return false;
      if (filterStatus === 'active' && !cat.isActive) return false;
      if (filterStatus === 'inactive' && cat.isActive) return false;
      if (
        term &&
        !cat.name.toLowerCase().includes(term) &&
        !cat.code.toLowerCase().includes(term) &&
        !cat.slug.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [categories, catSearch, filterDomain, filterApproval, filterWet, filterStatus]);

  const [showForm, setShowForm] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CategoryRow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [code, setCode] = useState('');
  const [domain, setDomain] = useState<CategoryDomain>('general');
  const [numberFormat, setNumberFormat] = useState(DEFAULT_NUMBER_FORMAT);
  const formatInputRef = useRef<HTMLInputElement>(null);
  const [defaultVisibility, setDefaultVisibility] = useState<VisibilityLevel>('internal');
  const [stampPosition, setStampPosition] = useState<StampingPosition>('footer');
  const [description, setDescription] = useState('');
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [allowManualNumber, setAllowManualNumber] = useState(true);
  const [requiresWetSignature, setRequiresWetSignature] = useState(false);
  const [hasExpiry, setHasExpiry] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [allowedUnitIds, setAllowedUnitIds] = useState<number[]>([]);
  const [flows, setFlows] = useState<FlowDraft[]>([]);

  const columns: ColumnDef<DmsTableFeatures, CategoryRow, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Kategori & Format Nomor',
      cell: ({ row }) => {
        const cat = row.original;
        return (
          <div className="max-w-[320px] space-y-0.5">
            <div className="truncate font-semibold text-foreground" title={cat.name}>
              {cat.name}
            </div>
            <div className="truncate font-mono text-[11px] text-muted-foreground">
              {cat.code} • {cat.numberFormat}
            </div>
            {cat.description ? (
              <div className="line-clamp-1 text-[11px] text-muted-foreground">
                {cat.description}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: 'domain',
      header: 'Domain & Visibilitas',
      cell: ({ row }) => {
        const cat = row.original;
        return (
          <div className="flex flex-col items-start gap-1 whitespace-nowrap">
            <StatusBadge label={cat.domain} tone="info" />
            <StatusBadge
              label={cat.defaultVisibility}
              tone={cat.defaultVisibility === 'public' ? 'success' : 'neutral'}
            />
          </div>
        );
      },
    },
    {
      id: 'rules',
      header: 'Aturan & Unit',
      cell: ({ row }) => {
        const cat = row.original;
        return (
          <div className="flex flex-col items-start gap-1 whitespace-nowrap">
            <div className="flex items-center gap-1">
              {cat.requiresWetSignature ? (
                <StatusBadge label="TTD Basah" tone="warning" />
              ) : (
                <StatusBadge label="Digital/QR" tone="neutral" />
              )}
              {cat.hasExpiry ? <StatusBadge label="Masa Berlaku" tone="warning" /> : null}
            </div>
            <span className="text-[11px] text-muted-foreground">
              Cakupan:{' '}
              {cat.allowedUnitIds.length > 0 ? `${cat.allowedUnitIds.length} Unit` : 'Semua Unit'}
            </span>
          </div>
        );
      },
    },
    {
      id: 'approvalFlows',
      header: 'Alur Persetujuan',
      cell: ({ row }) => {
        const cat = row.original;
        if (cat.approvalFlows.length === 0) {
          return (
            <span className="whitespace-nowrap text-xs text-muted-foreground">Langsung terbit</span>
          );
        }
        return (
          <div className="flex max-w-[300px] flex-wrap items-center gap-1">
            {cat.approvalFlows.map((step, idx) => (
              <div key={step.id} className="flex items-center gap-1 whitespace-nowrap">
                <StatusBadge
                  label={`${step.stepOrder}. ${step.approverRole}${step.isMandatory ? '' : ' (ops)'}`}
                  tone={
                    step.approverRole === 'warek_1' ||
                    step.approverRole === 'warek_2' ||
                    step.approverRole === 'ketua_senat'
                      ? 'success'
                      : 'neutral'
                  }
                />
                {idx < cat.approvalFlows.length - 1 ? (
                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                ) : null}
              </div>
            ))}
          </div>
        );
      },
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
        const cat = row.original;
        return (
          <TableRowActions
            className="w-full"
            actions={[
              {
                key: 'edit',
                label: `Edit kategori ${cat.name}`,
                icon: Pencil,
                tone: 'primary',
                hidden: !canUpdate,
                onClick: () => openEdit(cat),
              },
              {
                key: 'delete',
                label: `Hapus kategori ${cat.name}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !canDelete,
                onClick: () => setDeleteTarget(cat),
              },
            ]}
          />
        );
      },
    },
  ];

  const handleInsertFormatToken = (token: string) => {
    const inputEl = formatInputRef.current;
    if (!inputEl) {
      setNumberFormat((prev) => `${prev}${token}`);
      return;
    }
    const start = inputEl.selectionStart ?? numberFormat.length;
    const end = inputEl.selectionEnd ?? numberFormat.length;
    const next = `${numberFormat.slice(0, start)}${token}${numberFormat.slice(end)}`;
    setNumberFormat(next);
    window.requestAnimationFrame(() => {
      inputEl.focus();
      const cursor = start + token.length;
      inputEl.setSelectionRange(cursor, cursor);
    });
  };

  const resetForm = () => {
    setEditingCat(null);
    setName('');
    setSlug('');
    setCode('');
    setDomain('general');
    setNumberFormat(DEFAULT_NUMBER_FORMAT);
    setDefaultVisibility('internal');
    setStampPosition('footer');
    setDescription('');
    setRequiresApproval(false);
    setAllowManualNumber(true);
    setRequiresWetSignature(false);
    setHasExpiry(false);
    setIsActive(true);
    setAllowedUnitIds([]);
    setFlows([]);
    setFormError(null);
  };

  const openCreate = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (cat: CategoryRow) => {
    setEditingCat(cat);
    setName(cat.name);
    setSlug(cat.slug);
    setCode(cat.code);
    setDomain((cat.domain as CategoryDomain) || 'general');
    setNumberFormat(cat.numberFormat);
    setDefaultVisibility((cat.defaultVisibility as VisibilityLevel) || 'internal');
    setStampPosition((cat.stampPosition as StampingPosition) || 'footer');
    setDescription(cat.description ?? '');
    setRequiresApproval(cat.requiresApproval);
    setAllowManualNumber(cat.allowManualNumber);
    setRequiresWetSignature(cat.requiresWetSignature);
    setHasExpiry(cat.hasExpiry);
    setIsActive(cat.isActive);
    setAllowedUnitIds([...cat.allowedUnitIds]);
    setFlows(
      cat.approvalFlows.map((f) => ({
        approverRole: f.approverRole as ApproverRole,
        stepLabel: f.stepLabel ?? '',
        isMandatory: f.isMandatory,
      })),
    );
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);
    setWarnings([]);

    const payload = {
      name: name.trim(),
      slug: (slug.trim() || toSlug(name)).toLowerCase(),
      code: code.trim().toUpperCase(),
      domain,
      numberFormat: numberFormat.trim(),
      defaultVisibility,
      stampPosition,
      description: description.trim() || null,
      requiresApproval: flows.length > 0 ? true : requiresApproval,
      allowManualNumber,
      requiresWetSignature,
      hasExpiry,
      isActive,
      allowedUnitIds,
      approvalFlows: flows.map((f, idx) => ({
        stepOrder: idx + 1,
        approverRole: f.approverRole,
        stepLabel: f.stepLabel.trim() || null,
        isMandatory: f.isMandatory,
      })),
    };

    try {
      if (editingCat) {
        const parsed = updateDocumentCategorySchema.safeParse(payload);
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input perubahan kategori tidak valid');
          return;
        }
        const res = await updateCategory.mutateAsync({ id: editingCat.id, input: parsed.data });
        const metaWarnings = (res as { meta?: { warnings?: string[] } }).meta?.warnings ?? [];
        setWarnings(metaWarnings);
        setFeedback(`Kategori '${payload.name}' berhasil diperbarui.`);
      } else {
        const parsed = createDocumentCategorySchema.safeParse(payload);
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input kategori tidak valid');
          return;
        }
        const res = await createCategory.mutateAsync(parsed.data);
        const metaWarnings = (res as { meta?: { warnings?: string[] } }).meta?.warnings ?? [];
        setWarnings(metaWarnings);
        setFeedback(`Kategori '${payload.name}' berhasil dibuat.`);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan kategori dokumen');
    }
  };

  const isSaving = createCategory.isPending || updateCategory.isPending;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kategori Dokumen & Alur Approval"
        description="Kelola kategori dokumen, pemetaan CategoryDomain, kebijakan TTD basah/masa berlaku, dan tahapan persetujuan berjenjang."
        actions={
          canCreate ? (
            <Button size="sm" onClick={openCreate}>
              <Plus />
              Tambah Kategori
            </Button>
          ) : null
        }
      />

      {feedback ? (
        <AutoAlert type="success" message={feedback} onClose={() => setFeedback(null)} />
      ) : null}

      {warnings.length > 0 ? (
        <AutoAlert
          type="warning"
          title="Peringatan Kesesuaian Domain Approval"
          message={warnings.join(' • ')}
          durationMs={8000}
          onClose={() => setWarnings([])}
        />
      ) : null}

      {deleteCategory.isError ? (
        <AutoAlert
          type="error"
          message={deleteCategory.error.message}
          onClose={() => deleteCategory.reset()}
        />
      ) : null}

      <FormDialog
        open={showForm}
        onOpenChange={(o) => {
          if (!o) {
            resetForm();
            setShowForm(false);
          }
        }}
        title={editingCat ? `Edit Kategori: ${editingCat.name}` : 'Tambah Kategori Dokumen Baru'}
        widthClassName="max-w-5xl"
      >
        <div>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="cat-name">Nama Kategori *</Label>
                <Input
                  id="cat-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!editingCat) setSlug(toSlug(e.target.value));
                  }}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cat-slug">Slug *</Label>
                <Input
                  id="cat-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="sk-akademik"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cat-code">Kode Kategori *</Label>
                <Input
                  id="cat-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="SK-AKD"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cat-domain">Domain Substansi *</Label>
                <Select
                  id="cat-domain"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value as CategoryDomain)}
                >
                  {CATEGORY_DOMAINS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1 lg:col-span-2">
                <Label htmlFor="cat-format">Format Penomoran *</Label>
                <Input
                  ref={formatInputRef}
                  id="cat-format"
                  value={numberFormat}
                  onChange={(e) => setNumberFormat(e.target.value)}
                  className="font-mono text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cat-vis">Visibilitas Default</Label>
                <Select
                  id="cat-vis"
                  value={defaultVisibility}
                  onChange={(e) => setDefaultVisibility(e.target.value as VisibilityLevel)}
                >
                  {VISIBILITY_LEVELS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cat-stamp">Posisi Stempel QR</Label>
                <Select
                  id="cat-stamp"
                  value={stampPosition}
                  onChange={(e) => setStampPosition(e.target.value as StampingPosition)}
                >
                  {STAMPING_POSITIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1 sm:col-span-2 lg:col-span-4">
                <NumberFormatGuide
                  value={numberFormat}
                  categoryCode={code}
                  units={unitsQuery.data ?? []}
                  onChangeFormat={setNumberFormat}
                  onInsertToken={handleInsertFormatToken}
                />
              </div>
              <div className="space-y-1 sm:col-span-2 lg:col-span-4">
                <Label htmlFor="cat-desc">Deskripsi</Label>
                <Input
                  id="cat-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 rounded-md border border-border p-3 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={requiresApproval}
                  onChange={(e) => setRequiresApproval(e.target.checked)}
                />
                <span>Wajib Approval</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowManualNumber}
                  onChange={(e) => setAllowManualNumber(e.target.checked)}
                />
                <span>Izinkan Nomor Manual</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={requiresWetSignature}
                  onChange={(e) => setRequiresWetSignature(e.target.checked)}
                />
                <span>Wajib TTD Basah</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={hasExpiry}
                  onChange={(e) => setHasExpiry(e.target.checked)}
                />
                <span>Punya Masa Berlaku</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Aktif</span>
              </label>
            </div>

            {/* Approval Flow Builder */}
            <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Alur Persetujuan Berjenjang</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setFlows((prev) => [
                      ...prev,
                      { approverRole: 'dekan', stepLabel: '', isMandatory: true },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Tahap</span>
                </Button>
              </div>

              {flows.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Kosongkan jika dokumen pada kategori ini langsung terbit tanpa alur approval.
                </p>
              ) : (
                <div className="space-y-2">
                  {flows.map((step, idx) => (
                    <div
                      key={idx}
                      className="grid gap-2 rounded border border-border bg-card p-2 sm:grid-cols-12"
                    >
                      <div className="flex items-center text-xs font-semibold text-muted-foreground sm:col-span-1">
                        #{idx + 1}
                      </div>
                      <div className="sm:col-span-4">
                        <Select
                          className="h-8 text-xs"
                          value={step.approverRole}
                          onChange={(e) =>
                            setFlows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, approverRole: e.target.value as ApproverRole }
                                  : item,
                              ),
                            )
                          }
                        >
                          {APPROVER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          className="h-8 text-xs"
                          placeholder="Label tahap (opsional)"
                          value={step.stepLabel}
                          onChange={(e) =>
                            setFlows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, stepLabel: e.target.value } : item,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="flex items-center sm:col-span-2">
                        <label className="flex items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={step.isMandatory}
                            onChange={(e) =>
                              setFlows((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, isMandatory: e.target.checked } : item,
                                ),
                              )
                            }
                          />
                          <span>Wajib</span>
                        </label>
                      </div>
                      <div className="flex justify-end sm:col-span-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          aria-label="Hapus tahap approval"
                          onClick={() => setFlows((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Allowed Units Restriction */}
            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  Batasan Unit Pengusul (
                  {allowedUnitIds.length === 0
                    ? 'Semua Unit'
                    : `${allowedUnitIds.length} Unit Dipilih`}
                  )
                </span>
                {allowedUnitIds.length > 0 ? (
                  <button
                    type="button"
                    className="text-primary hover:underline"
                    onClick={() => setAllowedUnitIds([])}
                  >
                    Buka untuk Semua Unit
                  </button>
                ) : null}
              </div>
              <div className="grid max-h-36 gap-1.5 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
                {allUnits.map((u) => (
                  <label key={u.id} className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={allowedUnitIds.includes(u.id)}
                      onChange={(e) =>
                        setAllowedUnitIds((prev) =>
                          e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                        )
                      }
                    />
                    <span className="truncate">
                      {u.code} — {u.name}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {formError ? <p className="text-xs text-destructive">{formError}</p> : null}

            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving
                  ? 'Menyimpan...'
                  : editingCat
                    ? 'Simpan Perubahan Kategori'
                    : 'Simpan Kategori Baru'}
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
        searchValue={catSearch}
        onSearchChange={setCatSearch}
        searchPlaceholder="Cari nama, kode, atau slug kategori..."
        activeFilterCount={
          (catSearch.trim() ? 1 : 0) +
          (filterDomain ? 1 : 0) +
          (filterApproval ? 1 : 0) +
          (filterWet ? 1 : 0) +
          (filterStatus ? 1 : 0)
        }
        onReset={() => {
          setCatSearch('');
          setFilterDomain('');
          setFilterApproval('');
          setFilterWet('');
          setFilterStatus('');
        }}
        resultSummary={`${filteredCategories.length} dari ${categories.length} kategori`}
        filterModalTitle="Filter Kategori Dokumen"
        filterModalDescription="Saring kategori berdasarkan domain, alur persetujuan, kebijakan TTD basah, dan status aktif."
        filterModalCount={
          (filterDomain ? 1 : 0) +
          (filterApproval ? 1 : 0) +
          (filterWet ? 1 : 0) +
          (filterStatus ? 1 : 0)
        }
        onResetModalFilters={() => {
          setFilterDomain('');
          setFilterApproval('');
          setFilterWet('');
          setFilterStatus('');
        }}
        filterModalContent={
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="filter-cat-domain">Domain Kategori</Label>
              <Select
                id="filter-cat-domain"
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
              <Label htmlFor="filter-cat-approval">Alur Persetujuan</Label>
              <Select
                id="filter-cat-approval"
                value={filterApproval}
                onChange={(e) => setFilterApproval(e.target.value as '' | 'yes' | 'no')}
              >
                <option value="">Semua Alur</option>
                <option value="yes">Wajib Approval</option>
                <option value="no">Langsung Terbit</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-cat-wet">Kebijakan Tanda Tangan</Label>
              <Select
                id="filter-cat-wet"
                value={filterWet}
                onChange={(e) => setFilterWet(e.target.value as '' | 'yes' | 'no')}
              >
                <option value="">Semua TTD</option>
                <option value="yes">TTD Basah</option>
                <option value="no">Digital/QR</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-cat-status">Status Kategori</Label>
              <Select
                id="filter-cat-status"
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

      <ServerDataTable
        caption="Tabel Kategori Dokumen & Alur Persetujuan UNIVBI"
        columns={columns}
        data={filteredCategories}
        page={1}
        limit={100}
        total={filteredCategories.length}
        isLoading={categoriesQuery.isPending}
        emptyMessage="Tidak ada kategori dokumen yang sesuai filter."
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Hapus Kategori ${deleteTarget?.name ?? ''}?`}
        description="Kategori yang sudah digunakan oleh dokumen aktif tidak dapat dihapus."
        confirmLabel="Hapus Kategori"
        destructive
        isLoading={deleteCategory.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteCategory.mutateAsync(deleteTarget.id);
            setFeedback(`Kategori '${deleteTarget.name}' berhasil dihapus.`);
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
