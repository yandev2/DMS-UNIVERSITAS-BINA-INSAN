import { BORANG_VIEW_PERMISSIONS } from '@dms/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { AdminBorangPage } from '@/features/borang/components/admin-borang-page';
import { hasAnyClientPermission } from '@/lib/rbac';

export const Route = createFileRoute('/admin/borang')({
  component: AdminBorangRoute,
});

function AdminBorangRoute() {
  const meQuery = useCurrentUserQuery();
  const canAccess = hasAnyClientPermission(meQuery.data, BORANG_VIEW_PERMISSIONS);

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <AdminBorangPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Anda tidak memiliki izin untuk mengakses halaman Bank Data Borang.</span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
