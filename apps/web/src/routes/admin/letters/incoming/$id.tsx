import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { IncomingDetailPage } from '@/features/letters/components/incoming-detail-page';

export const Route = createFileRoute('/admin/letters/incoming/$id')({
  component: AdminIncomingLetterDetailRoute,
});

function AdminIncomingLetterDetailRoute() {
  const { id } = Route.useParams();
  return (
    <AdminShell>
      <IncomingDetailPage id={Number(id)} />
    </AdminShell>
  );
}
