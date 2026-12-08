import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { UnitHierarchyPage } from '@/features/master/components/unit-hierarchy-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/units/hierarchy')({
  validateSearch: parseAdminListSearch,
  component: AdminUnitHierarchyRoute,
});

function AdminUnitHierarchyRoute() {
  return (
    <AdminShell>
      <UnitHierarchyPage />
    </AdminShell>
  );
}
