import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { ProfilePage } from '@/features/auth/components/profile-page';

export const Route = createFileRoute('/admin/profile')({
  component: AdminProfileRoute,
});

function AdminProfileRoute() {
  return (
    <AdminShell>
      <ProfilePage />
    </AdminShell>
  );
}
