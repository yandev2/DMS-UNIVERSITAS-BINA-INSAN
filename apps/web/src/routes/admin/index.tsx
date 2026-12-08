import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { OperationalDashboard } from '@/features/dashboard/components/operational-dashboard';

export const Route = createFileRoute('/admin/')({
  component: AdminDashboardPage,
});

function AdminDashboardPage() {
  return (
    <AdminShell>
      <OperationalDashboard />
    </AdminShell>
  );
}
