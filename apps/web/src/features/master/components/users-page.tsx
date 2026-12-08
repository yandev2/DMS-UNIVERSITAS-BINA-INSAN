import { useState, type FormEvent } from 'react';
import { createUserSchema, updateUserSchema } from '@dms/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Trash2 } from 'lucide-react';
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
  useCreateUserMutation,
  useDeleteUserMutation,
  useRolesQuery,
  useUnitsQuery,
  useUpdateUserMutation,
  useUsersQuery,
} from '../api';

interface UserRowItem extends Record<string, unknown> {
  id: number;
  name: string;
  email: string;
  nidnNip: string | null;
  positionTitle: string | null;
  phone: string | null;
  unitId: number | null;
  unitCode: string | null;
  unitName: string | null;
  isActive: boolean;
  roles: Array<{ id: number; name: string; displayName: string }>;
}

export function UsersPage() {
  const meQuery = useCurrentUserQuery();
  const isSuper = Boolean(meQuery.data?.roles.includes('super_admin'));
  const canCreate = isSuper || Boolean(meQuery.data?.permissions.includes('create:user'));
  const canUpdate = isSuper || Boolean(meQuery.data?.permissions.includes('update:user'));
  const canDelete = isSuper || Boolean(meQuery.data?.permissions.includes('delete:user'));

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filterUnitId, setFilterUnitId] = useState('');
  const [filterRoleId, setFilterRoleId] = useState('');
  const [filterStatus, setFilterStatus] = useState<'' | 'active' | 'inactive'>('');
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRowItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRowItem | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [nidnNip, setNidnNip] = useState('');
  const [phone, setPhone] = useState('');
  const [positionTitle, setPositionTitle] = useState('');
  const [password, setPassword] = useState('');
  const [unitId, setUnitId] = useState('');
  const [selectedRoleIds, setSelectedRoleIds] = useState<number[]>([]);
  const [isActive, setIsActive] = useState(true);

  const usersQuery = useUsersQuery({
    page,
    q: search.trim() || undefined,
    unitId: filterUnitId ? Number(filterUnitId) : undefined,
    roleId: filterRoleId ? Number(filterRoleId) : undefined,
    isActive: filterStatus === '' ? undefined : filterStatus === 'active',
  });
  const unitsQuery = useUnitsQuery();
  const rolesQuery = useRolesQuery();
  const createUser = useCreateUserMutation();
  const updateUser = useUpdateUserMutation();
  const deleteUser = useDeleteUserMutation();

  const items: UserRowItem[] = (usersQuery.data?.data ?? []).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    nidnNip: u.nidnNip,
    positionTitle: u.positionTitle,
    phone: u.phone,
    unitId: u.unitId,
    unitCode: u.unitCode,
    unitName: u.unitName,
    isActive: u.isActive,
    roles: u.roles,
  }));
  const meta = usersQuery.data?.meta;
  const allRoles = rolesQuery.data?.roles ?? [];

  const resetForm = () => {
    setEditingUser(null);
    setName('');
    setEmail('');
    setNidnNip('');
    setPhone('');
    setPositionTitle('');
    setPassword('');
    setUnitId('');
    setSelectedRoleIds([]);
    setIsActive(true);
    setFormError(null);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (u: UserRowItem) => {
    setEditingUser(u);
    setName(u.name);
    setEmail(u.email);
    setNidnNip(u.nidnNip ?? '');
    setPhone(u.phone ?? '');
    setPositionTitle(u.positionTitle ?? '');
    setPassword('');
    setUnitId(u.unitId ? String(u.unitId) : '');
    setSelectedRoleIds(u.roles.map((r) => r.id));
    setIsActive(u.isActive);
    setFormError(null);
    setShowForm(true);
  };

  const toggleRole = (roleId: number) => {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    try {
      if (editingUser) {
        const parsed = updateUserSchema.safeParse({
          name: name.trim(),
          email: email.trim(),
          nidnNip: nidnNip.trim() || null,
          phone: phone.trim() || null,
          positionTitle: positionTitle.trim() || null,
          unitId: unitId ? Number(unitId) : null,
          roleIds: selectedRoleIds,
          isActive,
          ...(password.trim() ? { password } : {}),
        });
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input perubahan pegawai tidak valid');
          return;
        }
        await updateUser.mutateAsync({ id: editingUser.id, input: parsed.data });
        setFeedback(`Akun pegawai ${name.trim()} berhasil diperbarui.`);
      } else {
        const parsed = createUserSchema.safeParse({
          name: name.trim(),
          email: email.trim(),
          nidnNip: nidnNip.trim() || null,
          phone: phone.trim() || null,
          positionTitle: positionTitle.trim() || null,
          password,
          unitId: unitId ? Number(unitId) : null,
          roleIds: selectedRoleIds,
          isActive,
        });
        if (!parsed.success) {
          setFormError(parsed.error.issues[0]?.message ?? 'Input pegawai tidak valid');
          return;
        }
        await createUser.mutateAsync(parsed.data);
        setFeedback(`Akun pegawai ${name.trim()} berhasil ditambahkan.`);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan akun pegawai');
    }
  };

  const columns: ColumnDef<DmsTableFeatures, UserRowItem, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Pegawai',
      cell: ({ row }) => (
        <div>
          <div className="text-xs font-semibold text-foreground">{row.original.name}</div>
          <div className="text-[11px] text-muted-foreground">
            {row.original.email} {row.original.nidnNip ? `• ${row.original.nidnNip}` : ''}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'unitCode',
      header: 'Unit & Jabatan',
      cell: ({ row }) => (
        <div>
          <div className="text-xs font-semibold text-foreground">
            {row.original.unitCode ?? '-'}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {row.original.positionTitle ?? '-'}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'roles',
      header: 'Role',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.roles.map((r) => (
            <StatusBadge key={r.id} label={r.name} tone="info" />
          ))}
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
      cell: ({ row }) => (
        <TableRowActions
          className="w-full"
          actions={[
            {
              key: 'edit',
              label: `Ubah akun ${row.original.name}`,
              icon: Pencil,
              tone: 'primary',
              hidden: !canUpdate,
              onClick: () => openEditForm(row.original),
            },
            {
              key: 'delete',
              label: `Hapus akun ${row.original.name}`,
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

  const isSaving = createUser.isPending || updateUser.isPending;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Manajemen Pegawai & Akun"
        description="Kelola akun pegawai, penempatan unit komando, reset kata sandi, dan penugasan multi-role."
        actions={
          canCreate ? (
            <Button size="sm" onClick={openCreateForm}>
              <Plus />
              Tambah Pegawai
            </Button>
          ) : null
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
        title={editingUser ? `Edit Akun Pegawai: ${editingUser.name}` : 'Tambah Akun Pegawai Baru'}
        widthClassName="max-w-5xl"
      >
        <div>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="u-name">Nama Lengkap *</Label>
                <Input
                  id="u-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-email">Email *</Label>
                <Input
                  id="u-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-nip">NIDN / NIP</Label>
                <Input id="u-nip" value={nidnNip} onChange={(e) => setNidnNip(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-phone">No. HP / Telepon</Label>
                <Input id="u-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-pos">Jabatan</Label>
                <Input
                  id="u-pos"
                  value={positionTitle}
                  onChange={(e) => setPositionTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-unit">Unit Kerja</Label>
                <Select id="u-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">(Tanpa Unit)</option>
                  {(unitsQuery.data ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} — {u.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-pass">
                  {editingUser ? 'Reset Kata Sandi (Opsional)' : 'Kata Sandi Awal *'}
                </Label>
                <Input
                  id="u-pass"
                  type="password"
                  placeholder={editingUser ? 'Kosongkan jika tidak diubah' : 'Minimal 8 karakter'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required={!editingUser}
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  <span>Akun Aktif (Dapat Login)</span>
                </label>
              </div>
            </div>

            <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
              <div className="text-xs font-semibold">
                Penugasan Role (Bisa Multi-Role — Minimal 1 Role) *
              </div>
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {allRoles.map((r) => (
                  <label
                    key={r.id}
                    className="flex cursor-pointer items-center gap-2 rounded border border-border bg-card px-2.5 py-1.5 text-xs hover:bg-accent/50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedRoleIds.includes(r.id)}
                      onChange={() => toggleRole(r.id)}
                    />
                    <span className="truncate">
                      <strong className="font-medium">{r.displayName}</strong>{' '}
                      <span className="text-muted-foreground">({r.name})</span>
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
                  : editingUser
                    ? 'Simpan Perubahan Pegawai'
                    : 'Simpan Pegawai Baru'}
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
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Cari nama, email, NIDN/NIP..."
        activeFilterCount={
          (search.trim() ? 1 : 0) +
          (filterUnitId ? 1 : 0) +
          (filterRoleId ? 1 : 0) +
          (filterStatus ? 1 : 0)
        }
        onReset={() => {
          setSearch('');
          setFilterUnitId('');
          setFilterRoleId('');
          setFilterStatus('');
          setPage(1);
        }}
        resultSummary={meta ? `${meta.total} pegawai` : undefined}
        filterModalTitle="Filter Data Pegawai"
        filterModalDescription="Saring daftar pegawai berdasarkan unit kerja, role, dan status akun."
        filterModalCount={(filterUnitId ? 1 : 0) + (filterRoleId ? 1 : 0) + (filterStatus ? 1 : 0)}
        onResetModalFilters={() => {
          setFilterUnitId('');
          setFilterRoleId('');
          setFilterStatus('');
          setPage(1);
        }}
        filterModalContent={
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="filter-user-unit">Unit Kerja</Label>
              <Select
                id="filter-user-unit"
                value={filterUnitId}
                onChange={(e) => {
                  setFilterUnitId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Semua Unit</option>
                {(unitsQuery.data ?? []).map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.code} — {u.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-user-role">Role</Label>
              <Select
                id="filter-user-role"
                value={filterRoleId}
                onChange={(e) => {
                  setFilterRoleId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Semua Role</option>
                {allRoles.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.displayName}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filter-user-status">Status Akun</Label>
              <Select
                id="filter-user-status"
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value as '' | 'active' | 'inactive');
                  setPage(1);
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

      {deleteUser.isError ? (
        <AutoAlert
          type="error"
          message={deleteUser.error.message}
          onClose={() => deleteUser.reset()}
        />
      ) : null}

      <ServerDataTable
        caption="Tabel Pegawai UNIVBI"
        columns={columns}
        data={items}
        page={meta?.page ?? 1}
        limit={meta?.limit ?? 20}
        total={meta?.total ?? items.length}
        isLoading={usersQuery.isPending}
        onPageChange={setPage}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Nonaktifkan & Hapus ${deleteTarget?.name ?? ''}?`}
        description="Akun akan di-soft-delete dan seluruh sesi aktifnya segera dicabut."
        confirmLabel="Hapus Akun"
        destructive
        isLoading={deleteUser.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteUser.mutateAsync(deleteTarget.id);
            setFeedback(`Akun pegawai ${deleteTarget.name} berhasil dihapus.`);
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
