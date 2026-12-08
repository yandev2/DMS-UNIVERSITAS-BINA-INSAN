import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { RolesPage } from '@/features/master/components/roles-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/roles')({
  validateSearch: parseAdminListSearch,
  component: AdminRolesRoute,
});

function AdminRolesRoute() {
  return (
    <AdminShell>
      <RolesPage />
    </AdminShell>
  );
}
