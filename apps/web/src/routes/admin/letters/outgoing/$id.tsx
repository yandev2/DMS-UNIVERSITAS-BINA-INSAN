import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { OutgoingDetailPage } from '@/features/letters/components/outgoing-detail-page';

export const Route = createFileRoute('/admin/letters/outgoing/$id')({
  component: AdminOutgoingLetterDetailRoute,
});

function AdminOutgoingLetterDetailRoute() {
  const { id } = Route.useParams();
  return (
    <AdminShell>
      <OutgoingDetailPage id={Number(id)} />
    </AdminShell>
  );
}
