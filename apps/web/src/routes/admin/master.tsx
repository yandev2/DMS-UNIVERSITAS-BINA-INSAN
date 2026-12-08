import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { AcademicMasterPage } from '@/features/master/components/academic-master-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/master')({
  validateSearch: parseAdminListSearch,
  component: AdminMasterRoute,
});

function AdminMasterRoute() {
  return (
    <AdminShell>
      <AcademicMasterPage />
    </AdminShell>
  );
}
