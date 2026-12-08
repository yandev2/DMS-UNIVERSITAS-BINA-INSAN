import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import {
  DocumentsListPage,
  type DocumentsInitialSearch,
} from '@/features/documents/components/documents-list-page';

const VALID_TABS = new Set(['all', 'public', 'internal', 'confidential', 'pending_me', 'trash']);

export const Route = createFileRoute('/admin/documents/')({
  validateSearch: (search: Record<string, unknown>): DocumentsInitialSearch => {
    const rawTab = typeof search['tab'] === 'string' ? search['tab'] : undefined;
    const tab =
      rawTab && VALID_TABS.has(rawTab) ? (rawTab as DocumentsInitialSearch['tab']) : undefined;
    const status =
      typeof search['status'] === 'string' && search['status'] ? search['status'] : undefined;

    return {
      ...(tab ? { tab } : {}),
      ...(status ? { status } : {}),
    };
  },
  component: AdminDocumentsListRoute,
});

function AdminDocumentsListRoute() {
  const search = Route.useSearch();
  return (
    <AdminShell>
      <DocumentsListPage initialSearch={search} />
    </AdminShell>
  );
}
