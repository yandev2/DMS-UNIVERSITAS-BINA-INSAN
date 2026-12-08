import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { AdminBorangPage } from '@/features/borang/components/admin-borang-page';

export const Route = createFileRoute('/admin/borang')({
  component: AdminBorangRoute,
});

function AdminBorangRoute() {
  return (
    <AdminShell>
      <AdminBorangPage />
    </AdminShell>
  );
}
