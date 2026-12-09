import { AUDIT_LOG_PERMISSIONS } from '@dms/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { AuditLogsPage } from '@/features/operations/components/audit-logs-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/audit-logs')({
  validateSearch: parseAdminListSearch,
  component: AdminAuditLogsRoute,
});

function AdminAuditLogsRoute() {
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;
  const canAccess =
    Boolean(user?.roles.includes('super_admin')) ||
    AUDIT_LOG_PERMISSIONS.some((p) => Boolean(user?.permissions.includes(p)));

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <AuditLogsPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Anda tidak memiliki izin untuk mengakses halaman Riwayat Aktivitas (Audit Log).
            </span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
