import { useState, type FormEvent } from 'react';
import {
  changePasswordSchema,
  createShortcutSchema,
  MAX_USER_SHORTCUTS,
  updateProfileSchema,
} from '@dms/shared';
import { ExternalLink, KeyRound, Link2, Plus, Trash2, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AutoAlert } from '@/components/shared/auto-alert';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import {
  useChangePasswordMutation,
  useCreateShortcutMutation,
  useCurrentUserQuery,
  useDeleteShortcutMutation,
  useUpdateProfileMutation,
} from '../api';

export function ProfilePage() {
  const meQuery = useCurrentUserQuery();
  const updateProfile = useUpdateProfileMutation();
  const changePassword = useChangePasswordMutation();
  const createShortcut = useCreateShortcutMutation();
  const deleteShortcut = useDeleteShortcutMutation();

  const user = meQuery.data;

  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [shortcutTitle, setShortcutTitle] = useState('');
  const [shortcutUrl, setShortcutUrl] = useState('');
  const [shortcutMsg, setShortcutMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!user) {
    return <p className="text-sm text-muted-foreground">Memuat profil pengguna...</p>;
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    const parsed = updateProfileSchema.safeParse({
      name: name || user.name,
      email: email || user.email,
      phone: phone || null,
    });
    if (!parsed.success) {
      setProfileMsg({
        type: 'error',
        text: parsed.error.issues[0]?.message ?? 'Input profil tidak valid',
      });
      return;
    }
    try {
      await updateProfile.mutateAsync(parsed.data);
      setProfileMsg({ type: 'success', text: 'Profil berhasil diperbarui.' });
    } catch (err) {
      setProfileMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui profil',
      });
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setPwdMsg({
        type: 'error',
        text: parsed.error.issues[0]?.message ?? 'Input kata sandi tidak valid',
      });
      return;
    }
    try {
      await changePassword.mutateAsync(parsed.data);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg({ type: 'success', text: 'Kata sandi berhasil diubah.' });
    } catch (err) {
      setPwdMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengubah kata sandi',
      });
    }
  };

  const handleAddShortcut = async (e: FormEvent) => {
    e.preventDefault();
    setShortcutMsg(null);
    const parsed = createShortcutSchema.safeParse({
      title: shortcutTitle,
      url: shortcutUrl,
      sortOrder: user.shortcuts.length,
    });
    if (!parsed.success) {
      setShortcutMsg({
        type: 'error',
        text: parsed.error.issues[0]?.message ?? 'Pintasan tidak valid',
      });
      return;
    }
    try {
      await createShortcut.mutateAsync(parsed.data);
      setShortcutTitle('');
      setShortcutUrl('');
      setShortcutMsg({ type: 'success', text: 'Pintasan ditambahkan.' });
    } catch (err) {
      setShortcutMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menambah pintasan',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil Mandiri & Pintasan Pribadi"
        description={`Unit: ${user.unit?.name ?? '-'} (${user.unit?.materializedPath ?? '-'})`}
        actions={
          <div className="flex flex-wrap gap-1.5">
            {user.roles.map((r) => (
              <StatusBadge key={r} label={r} tone="info" />
            ))}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              Identitas Pegawai
            </CardTitle>
            <CardDescription>NIDN/NIP: {user.nidnNip ?? '-'}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="prof-name">Nama Lengkap</Label>
                <Input
                  id="prof-name"
                  defaultValue={user.name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prof-email">Email</Label>
                <Input
                  id="prof-email"
                  type="email"
                  defaultValue={user.email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="prof-phone">No. HP</Label>
                <Input
                  id="prof-phone"
                  defaultValue={user.phone ?? ''}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              {profileMsg ? (
                <AutoAlert
                  type={profileMsg.type}
                  message={profileMsg.text}
                  onClose={() => setProfileMsg(null)}
                />
              ) : null}
              <Button type="submit" size="sm" disabled={updateProfile.isPending}>
                Simpan Profil
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Ubah Kata Sandi
            </CardTitle>
            <CardDescription>Minimal 8 karakter dengan validasi sandi saat ini.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="pwd-current">Kata Sandi Saat Ini</Label>
                <Input
                  id="pwd-current"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pwd-new">Kata Sandi Baru</Label>
                <Input
                  id="pwd-new"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pwd-confirm">Konfirmasi Kata Sandi Baru</Label>
                <Input
                  id="pwd-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              {pwdMsg ? (
                <AutoAlert
                  type={pwdMsg.type}
                  message={pwdMsg.text}
                  onClose={() => setPwdMsg(null)}
                />
              ) : null}
              <Button type="submit" size="sm" disabled={changePassword.isPending}>
                Perbarui Kata Sandi
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-primary" />
            Pintasan Web Pribadi ({user.shortcuts.length}/{MAX_USER_SHORTCUTS})
          </CardTitle>
          <CardDescription>
            Tautan cepat pribadi (SIAKAD, Sister, PDDIKTI, dll.) yang tampil di topbar & dashboard.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={(e) => void handleAddShortcut(e)} className="grid gap-2 sm:grid-cols-3">
            <Input
              placeholder="Judul pintasan (mis. SIAKAD)"
              value={shortcutTitle}
              onChange={(e) => setShortcutTitle(e.target.value)}
              required
            />
            <Input
              placeholder="https://siakad.univbinainsan.ac.id"
              value={shortcutUrl}
              onChange={(e) => setShortcutUrl(e.target.value)}
              required
            />
            <Button
              type="submit"
              size="sm"
              disabled={createShortcut.isPending || user.shortcuts.length >= MAX_USER_SHORTCUTS}
            >
              <Plus />
              Tambah Pintasan
            </Button>
          </form>
          {shortcutMsg ? (
            <AutoAlert
              type={shortcutMsg.type}
              message={shortcutMsg.text}
              onClose={() => setShortcutMsg(null)}
            />
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {user.shortcuts.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-md border border-border bg-background px-3 py-2 text-sm"
              >
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 truncate font-medium hover:text-primary"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </a>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Hapus pintasan ${item.title}`}
                  onClick={() => void deleteShortcut.mutateAsync(item.id)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
