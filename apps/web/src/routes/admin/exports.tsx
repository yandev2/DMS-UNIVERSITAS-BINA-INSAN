import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { ExportsPage } from '@/features/operations/components/exports-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/exports')({
  validateSearch: parseAdminListSearch,
  component: AdminExportsRoute,
});

function AdminExportsRoute() {
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;
  const canAccess =
    Boolean(user?.roles.includes('super_admin')) ||
    Boolean(user?.permissions.includes('document.export_excel')) ||
    Boolean(user?.permissions.includes('archive.bulk_export_zip'));

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <ExportsPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Akses ditolak. Halaman Ekspor &amp; Unduh Massal hanya untuk Super Admin atau Staf
              Pusat Data.
            </span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
