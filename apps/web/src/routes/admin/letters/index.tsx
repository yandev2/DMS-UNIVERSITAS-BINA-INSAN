import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import {
  LettersWorkspacePage,
  type LettersInitialSearch,
} from '@/features/letters/components/letters-workspace-page';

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
  return (
    <AdminShell>
      <LettersWorkspacePage initialSearch={search} />
    </AdminShell>
  );
}
