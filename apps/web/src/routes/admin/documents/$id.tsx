import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import { DocumentDetailPage } from '@/features/documents/components/document-detail-page';

export const Route = createFileRoute('/admin/documents/$id')({
  component: AdminDocumentDetailRoute,
});

function AdminDocumentDetailRoute() {
  const { id } = Route.useParams();
  return (
    <AdminShell>
      <DocumentDetailPage documentId={Number(id)} />
    </AdminShell>
  );
}
