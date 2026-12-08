import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { UnitsPage } from '@/features/master/components/units-page';

export const Route = createFileRoute('/admin/units/')({
  component: AdminUnitsRoute,
});

function AdminUnitsRoute() {
  return (
    <AdminShell>
      <UnitsPage />
    </AdminShell>
  );
}
