import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { UnitsPage } from '@/features/master/components/units-page';
import { hasClientPermission } from '@/lib/rbac';

export const Route = createFileRoute('/admin/units/')({
  component: AdminUnitsRoute,
});

function AdminUnitsRoute() {
  const meQuery = useCurrentUserQuery();
  const canAccess = hasClientPermission(meQuery.data, 'view_any:unit');

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <UnitsPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Anda tidak memiliki izin untuk mengakses halaman Struktur Unit.</span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
