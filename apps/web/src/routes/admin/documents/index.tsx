import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  DocumentsListPage,
  type DocumentsInitialSearch,
} from '@/features/documents/components/documents-list-page';
import { hasAnyClientPermission } from '@/lib/rbac';

const VALID_TABS = new Set(['all', 'public', 'internal', 'confidential', 'pending_me', 'trash']);
const DOCUMENT_ROUTE_PERMISSIONS = ['view_any:document', 'view:document'] as const;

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
  const meQuery = useCurrentUserQuery();
  const canAccess = hasAnyClientPermission(meQuery.data, DOCUMENT_ROUTE_PERMISSIONS);

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <DocumentsListPage initialSearch={search} />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Anda tidak memiliki izin untuk mengakses halaman E-Arsip Dokumen.</span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
