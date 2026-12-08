import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { CategoriesPage } from '@/features/master/components/categories-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/categories')({
  validateSearch: parseAdminListSearch,
  component: AdminCategoriesRoute,
});

function AdminCategoriesRoute() {
  return (
    <AdminShell>
      <CategoriesPage />
    </AdminShell>
  );
}
