import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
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
  return (
    <AdminShell>
      <AdminPermitsPage initialSearch={search} />
    </AdminShell>
  );
}
