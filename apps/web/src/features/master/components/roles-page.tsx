import { useMemo, useState, type FormEvent } from 'react';
import { createRoleSchema, PERMISSION_GROUP_META, updateRoleSchema } from '@dms/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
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
  useCreateRoleMutation,
  useDeleteRoleMutation,
  useRolesQuery,
  useUpdateRoleMutation,
} from '../api';

interface RoleItem extends Record<string, unknown> {
  id: number;
  name: string;
  displayName: string;
  description: string | null;
  isSystem: boolean;
  permissionIds: number[];
  usersCount: number;
}

export function RolesPage() {
  const meQuery = useCurrentUserQuery();
  const isSuper = Boolean(meQuery.data?.roles.includes('super_admin'));
  const canCreate = isSuper || Boolean(meQuery.data?.permissions.includes('create:role'));
  const canUpdate = isSuper || Boolean(meQuery.data?.permissions.includes('update:role'));
  const canDelete = isSuper || Boolean(meQuery.data?.permissions.includes('delete:role'));

  const rolesQuery = useRolesQuery();
  const createRole = useCreateRoleMutation();
  const updateRole = useUpdateRoleMutation();
  const deleteRole = useDeleteRoleMutation();

  const roles: RoleItem[] = useMemo(() => rolesQuery.data?.roles ?? [], [rolesQuery.data?.roles]);
  const allPermissions = useMemo(
    () => rolesQuery.data?.permissions ?? [],
    [rolesQuery.data?.permissions],
  );

  const [roleSearch, setRoleSearch] = useState('');
  const [roleTypeFilter, setRoleTypeFilter] = useState<'' | 'system' | 'custom'>('');
  const [showForm, setShowForm] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoleItem | null>(null);

  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPermIds, setSelectedPermIds] = useState<number[]>([]);
  const [permFilter, setPermFilter] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const groupedPermissions = useMemo(() => {
    const term = permFilter.trim().toLowerCase();
    const map = new Map<string, Array<{ id: number; name: string; description: string | null }>>();
    for (const p of allPermissions) {
      const groupMeta = PERMISSION_GROUP_META[p.group];
      const matchesGroupMeta =
        groupMeta &&
        (groupMeta.label.toLowerCase().includes(term) ||
          groupMeta.keywords.toLowerCase().includes(term));

      if (
        term &&
        !p.name.toLowerCase().includes(term) &&
        !(p.description ?? '').toLowerCase().includes(term) &&
        !p.group.toLowerCase().includes(term) &&
        !matchesGroupMeta
      ) {
        continue;
      }
      const list = map.get(p.group) ?? [];
      list.push({ id: p.id, name: p.name, description: p.description });
      map.set(p.group, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const orderA = PERMISSION_GROUP_META[a]?.order ?? 999;
      const orderB = PERMISSION_GROUP_META[b]?.order ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b);
    });
  }, [allPermissions, permFilter]);

  const resetForm = () => {
    setEditingRole(null);
    setName('');
    setDisplayName('');
    setDescription('');
    setSelectedPermIds([]);
    setPermFilter('');
    setFormError(null);
  };

  const openCreate = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (role: RoleItem) => {
    setEditingRole(role);
    setName(role.name);
    setDisplayName(role.displayName);
    setDescription(role.description ?? '');
    setSelectedPermIds([...role.permissionIds]);
    setPermFilter('');
    setFormError(null);
    setShowForm(true);
  };

  const togglePerm = (id: number) => {
    setSelectedPermIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleGroup = (ids: number[], selectAll: boolean) => {
    setSelectedPermIds((prev) => {
      const set = new Set(prev);
      for (const id of ids) {
        if (selectAll) set.add(id);
        else set.delete(id);
      }
      return Array.from(set);
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    try {
      if (editingRole) {
        const isSuperAdminRole = editingRole.name === 'super_admin';
        const parsed = updateRoleSchema.safeParse({
          displayName: displayName.trim(),
          description: description.trim() || null,
          ...(isSuperAdminRole ? {} : { permissionIds: selectedPermIds }),
        });
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input perubahan role tidak valid');
          return;
        }
        await updateRole.mutateAsync({ id: editingRole.id, input: parsed.data });
        setFeedback(`Role '${editingRole.name}' berhasil diperbarui.`);
      } else {
        const parsed = createRoleSchema.safeParse({
          name: name.trim().toLowerCase(),
          displayName: displayName.trim(),
          description: description.trim() || null,
          permissionIds: selectedPermIds,
        });
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input role tidak valid');
          return;
        }
        await createRole.mutateAsync(parsed.data);
        setFeedback(`Role baru '${parsed.data.name}' berhasil dibuat.`);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan role');
    }
  };

  const filteredRoles = useMemo(() => {
    const term = roleSearch.trim().toLowerCase();
    return roles.filter((r) => {
      if (roleTypeFilter === 'system' && !r.isSystem) return false;
      if (roleTypeFilter === 'custom' && r.isSystem) return false;
      if (
        term &&
        !r.name.toLowerCase().includes(term) &&
        !r.displayName.toLowerCase().includes(term) &&
        !(r.description ?? '').toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [roles, roleSearch, roleTypeFilter]);

  const isSaving = createRole.isPending || updateRole.isPending;
  const isEditingSuperAdminRole = editingRole?.name === 'super_admin';

  const columns: ColumnDef<DmsTableFeatures, RoleItem, unknown>[] = [
    {
      accessorKey: 'displayName',
      header: 'Nama Role',
      cell: ({ row }) => (
        <div className="min-w-[200px]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span>{row.original.displayName}</span>
          </div>
          {row.original.description ? (
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {row.original.description}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: 'name',
      header: 'Kode & Tipe',
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-xs text-foreground">{row.original.name}</span>
          <StatusBadge
            label={row.original.isSystem ? 'Sistem' : 'Kustom'}
            tone={row.original.isSystem ? 'info' : 'neutral'}
          />
        </div>
      ),
    },
    {
      accessorKey: 'permissionIds',
      header: 'Jumlah Izin',
      cell: ({ row }) => (
        <span className="text-xs">
          <strong className="text-foreground">{row.original.permissionIds.length}</strong> izin
        </span>
      ),
    },
    {
      accessorKey: 'usersCount',
      header: 'Pegawai',
      cell: ({ row }) => (
        <span className="text-xs">
          <strong className="text-foreground">{row.original.usersCount}</strong> pegawai
        </span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className="block text-right">Aksi</span>,
      cell: ({ row }) => {
        const role = row.original;
        return (
          <TableRowActions
            className="w-full"
            actions={[
              {
                key: 'edit',
                label: `Ubah role ${role.displayName}`,
                icon: Pencil,
                tone: 'primary',
                hidden: !canUpdate,
                onClick: () => openEdit(role),
              },
              {
                key: 'delete',
                label: `Hapus role ${role.displayName}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !(canDelete && !role.isSystem),
                onClick: () => setDeleteTarget(role),
              },
            ]}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Matriks Role & Capability Permissions"
        description={`Kelola role fungsional UNIVBI & pemetaan izin akses (${allPermissions.length} total izin terdaftar).`}
        actions={
          canCreate ? (
            <Button size="sm" onClick={openCreate}>
              <Plus />
              Tambah Role
            </Button>
          ) : null
        }
      />

      {feedback ? (
        <AutoAlert type="success" message={feedback} onClose={() => setFeedback(null)} />
      ) : null}

      {deleteRole.isError ? (
        <AutoAlert
          type="error"
          message={deleteRole.error.message}
          onClose={() => deleteRole.reset()}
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
        title={
          editingRole
            ? `Edit Role & Izin: ${editingRole.displayName} (${editingRole.name})`
            : 'Buat Role Baru'
        }
        description={
          isEditingSuperAdminRole
            ? 'Izin role super_admin selalu penuh dan tidak dapat dicabut; Anda tetap dapat mengubah nama tampilan & deskripsi.'
            : `Terpilih ${selectedPermIds.length} dari ${allPermissions.length} izin.`
        }
        widthClassName="max-w-5xl"
      >
        <div>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="r-name">Kode Role (slug) *</Label>
                <Input
                  id="r-name"
                  placeholder="mis: auditor_internal"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={Boolean(editingRole)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r-display">Nama Tampilan *</Label>
                <Input
                  id="r-display"
                  placeholder="Auditor Internal Mutu"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r-desc">Deskripsi</Label>
                <Input
                  id="r-desc"
                  placeholder="Tugas dan ruang lingkup role"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            {!isEditingSuperAdminRole ? (
              <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold">Matriks Izin (Permissions)</div>
                  <div className="flex items-center gap-2">
                    <div className="relative w-72">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        className="h-8 pl-8 text-xs"
                        placeholder="Cari izin / modul (mis: izin penelitian)..."
                        value={permFilter}
                        onChange={(e) => setPermFilter(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedPermIds(allPermissions.map((p) => p.id))}
                    >
                      Pilih Semua
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedPermIds([])}
                    >
                      Kosongkan
                    </Button>
                  </div>
                </div>

                <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                  {groupedPermissions.length === 0 ? (
                    <div className="rounded-md border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">
                      Tidak ada modul atau izin yang cocok dengan pencarian "{permFilter}".
                    </div>
                  ) : null}
                  {groupedPermissions.map(([group, perms]) => {
                    const groupIds = perms.map((p) => p.id);
                    const checkedCount = groupIds.filter((id) =>
                      selectedPermIds.includes(id),
                    ).length;
                    const groupLabel = PERMISSION_GROUP_META[group]?.label;
                    return (
                      <div key={group} className="rounded-md border border-border bg-card p-2.5">
                        <div className="mb-2 flex items-center justify-between border-b border-border pb-1.5">
                          <span className="text-xs font-semibold text-foreground">
                            {groupLabel ? (
                              <>
                                <span>{groupLabel}</span>{' '}
                                <span className="font-mono text-[11px] font-normal text-muted-foreground">
                                  ({group})
                                </span>
                              </>
                            ) : (
                              <span className="font-mono uppercase">{group}</span>
                            )}{' '}
                            <span className="text-muted-foreground">
                              ({checkedCount}/{perms.length})
                            </span>
                          </span>
                          <div className="flex gap-2 text-[11px]">
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => toggleGroup(groupIds, true)}
                            >
                              Semua
                            </button>
                            <button
                              type="button"
                              className="text-muted-foreground hover:underline"
                              onClick={() => toggleGroup(groupIds, false)}
                            >
                              Lepas
                            </button>
                          </div>
                        </div>
                        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                          {perms.map((p) => (
                            <label
                              key={p.id}
                              className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent/50"
                            >
                              <input
                                type="checkbox"
                                className="mt-0.5"
                                checked={selectedPermIds.includes(p.id)}
                                onChange={() => togglePerm(p.id)}
                              />
                              <span className="min-w-0 leading-tight">
                                <span className="block truncate font-mono text-[11px] font-medium">
                                  {p.name}
                                </span>
                                {p.description ? (
                                  <span className="block truncate text-[10px] text-muted-foreground">
                                    {p.description}
                                  </span>
                                ) : null}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {formError ? <p className="text-xs text-destructive">{formError}</p> : null}

            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving
                  ? 'Menyimpan...'
                  : editingRole
                    ? 'Simpan Perubahan Role'
                    : 'Simpan Role Baru'}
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
        searchValue={roleSearch}
        onSearchChange={setRoleSearch}
        searchPlaceholder="Cari nama, kode, atau deskripsi role..."
        activeFilterCount={(roleSearch.trim() ? 1 : 0) + (roleTypeFilter ? 1 : 0)}
        onReset={() => {
          setRoleSearch('');
          setRoleTypeFilter('');
        }}
        resultSummary={`${filteredRoles.length} dari ${roles.length} role`}
        filterModalTitle="Filter Role & Izin"
        filterModalDescription="Saring daftar role berdasarkan klasifikasi role bawaan sistem atau role kustom."
        filterModalCount={roleTypeFilter ? 1 : 0}
        filterModalWidthClassName="max-w-md"
        onResetModalFilters={() => setRoleTypeFilter('')}
        filterModalContent={
          <div className="space-y-1.5">
            <Label htmlFor="filter-role-type">Tipe Role</Label>
            <Select
              id="filter-role-type"
              value={roleTypeFilter}
              onChange={(e) => setRoleTypeFilter(e.target.value as '' | 'system' | 'custom')}
            >
              <option value="">Semua Tipe Role</option>
              <option value="system">Role Sistem</option>
              <option value="custom">Role Kustom</option>
            </Select>
          </div>
        }
      />

      <ServerDataTable
        caption="Tabel Matriks Role & Capability Permissions UNIVBI"
        columns={columns}
        data={filteredRoles}
        page={1}
        limit={100}
        total={filteredRoles.length}
        isLoading={rolesQuery.isPending}
        emptyMessage="Tidak ada role yang sesuai filter."
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Hapus Role ${deleteTarget?.displayName ?? ''}?`}
        description="Role yang masih digunakan oleh pegawai aktif tidak dapat dihapus."
        confirmLabel="Hapus Role"
        destructive
        isLoading={deleteRole.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteRole.mutateAsync(deleteTarget.id);
            setFeedback(`Role '${deleteTarget.name}' berhasil dihapus.`);
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
