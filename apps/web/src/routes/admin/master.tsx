import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { AcademicMasterPage } from '@/features/master/components/academic-master-page';
import { hasAnyClientPermission } from '@/lib/rbac';
import { parseAdminListSearch } from '@/lib/route-search';

const MASTER_ROUTE_PERMISSIONS = [
  'create:academic_year',
  'update:academic_year',
  'create:accreditation_criterion',
  'update:accreditation_criterion',
] as const;

export const Route = createFileRoute('/admin/master')({
  validateSearch: parseAdminListSearch,
  component: AdminMasterRoute,
});

function AdminMasterRoute() {
  const meQuery = useCurrentUserQuery();
  const canAccess = hasAnyClientPermission(meQuery.data, MASTER_ROUTE_PERMISSIONS);

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <AcademicMasterPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Anda tidak memiliki izin untuk mengakses halaman Tahun Akademik &amp; Kriteria
              Akreditasi.
            </span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
