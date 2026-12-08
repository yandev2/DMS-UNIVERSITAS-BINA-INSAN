import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { SystemMaintenancePage } from '@/features/operations/components/system-maintenance-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/system')({
  validateSearch: parseAdminListSearch,
  component: AdminSystemRoute,
});

function AdminSystemRoute() {
  const meQuery = useCurrentUserQuery();
  const isSuper = Boolean(meQuery.data?.roles.includes('super_admin'));

  return (
    <AdminShell>
      {meQuery.isLoading ? null : isSuper ? (
        <SystemMaintenancePage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Akses ditolak. Halaman Sistem &amp; Backup hanya dapat diakses oleh Super Admin.
            </span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
