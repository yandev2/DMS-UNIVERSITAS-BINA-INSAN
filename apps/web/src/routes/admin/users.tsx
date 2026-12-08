import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { UsersPage } from '@/features/master/components/users-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/users')({
  validateSearch: parseAdminListSearch,
  component: AdminUsersRoute,
});

function AdminUsersRoute() {
  return (
    <AdminShell>
      <UsersPage />
    </AdminShell>
  );
}
