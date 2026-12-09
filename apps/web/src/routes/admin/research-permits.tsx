import { RESEARCH_PERMIT_VIEW_PERMISSIONS } from '@dms/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  AdminPermitsPage,
  type PermitsInitialSearch,
} from '@/features/research-permits/components/admin-permits-page';

export const Route = createFileRoute('/admin/research-permits')({
  validateSearch: (search: Record<string, unknown>): PermitsInitialSearch => {
    const status =
      typeof search['status'] === 'string' && search['status'] ? search['status'] : undefined;
    return { ...(status ? { status } : {}) };
  },
  component: AdminResearchPermitsRoute,
});

function AdminResearchPermitsRoute() {
  const search = Route.useSearch();
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;
  const canAccess =
    Boolean(user?.roles.includes('super_admin')) ||
    RESEARCH_PERMIT_VIEW_PERMISSIONS.some((p) => Boolean(user?.permissions.includes(p)));

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <AdminPermitsPage initialSearch={search} />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Anda tidak memiliki izin untuk mengakses halaman Izin Penelitian Mahasiswa.</span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
