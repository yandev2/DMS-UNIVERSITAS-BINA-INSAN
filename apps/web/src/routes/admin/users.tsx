import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { UsersPage } from '@/features/master/components/users-page';
import { hasClientPermission } from '@/lib/rbac';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/users')({
  validateSearch: parseAdminListSearch,
  component: AdminUsersRoute,
});

function AdminUsersRoute() {
  const meQuery = useCurrentUserQuery();
  const canAccess = hasClientPermission(meQuery.data, 'view_any:user');

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <UsersPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Anda tidak memiliki izin untuk mengakses halaman Pegawai &amp; Akun.</span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
