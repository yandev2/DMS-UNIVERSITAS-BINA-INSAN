import { PERMISSIONS } from '@dms/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  LettersWorkspacePage,
  type LettersInitialSearch,
} from '@/features/letters/components/letters-workspace-page';
import { hasAnyClientPermission } from '@/lib/rbac';

const LETTERS_ROUTE_PERMISSIONS = [
  'view_any:incoming_letter',
  'view:incoming_letter',
  'view_any:outgoing_letter',
  'view:outgoing_letter',
  PERMISSIONS.LETTER_MANAGE_CENTRAL,
] as const;

export const Route = createFileRoute('/admin/letters/')({
  validateSearch: (search: Record<string, unknown>): LettersInitialSearch => {
    const tab =
      search['tab'] === 'outgoing'
        ? 'outgoing'
        : search['tab'] === 'incoming'
          ? 'incoming'
          : search['tab'] === 'trash'
            ? 'trash'
            : undefined;
    const status =
      typeof search['status'] === 'string' && search['status'] ? search['status'] : undefined;
    const myTurn = search['myTurn'] === true || search['myTurn'] === 'true' ? true : undefined;
    const missingFile =
      search['missingFile'] === true || search['missingFile'] === 'true' ? true : undefined;

    return {
      ...(tab ? { tab } : {}),
      ...(status ? { status } : {}),
      ...(myTurn ? { myTurn } : {}),
      ...(missingFile ? { missingFile } : {}),
    };
  },
  component: AdminLettersRoute,
});

function AdminLettersRoute() {
  const search = Route.useSearch();
  const meQuery = useCurrentUserQuery();
  const canAccess = hasAnyClientPermission(meQuery.data, LETTERS_ROUTE_PERMISSIONS);

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <LettersWorkspacePage initialSearch={search} />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Anda tidak memiliki izin untuk mengakses halaman Surat Masuk &amp; Keluar.</span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
