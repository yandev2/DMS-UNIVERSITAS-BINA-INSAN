import { useState } from 'react';
import { CATEGORY_DOMAINS, ROLE_NAMES } from '@dms/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Activity, Building2, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { StatusBadge } from '@/components/shared/status-badge';
import { useApiHealthQuery } from '../api';

interface PhaseRow extends Record<string, unknown> {
  phase: string;
  module: string;
  status: 'done' | 'next' | 'planned';
}

const PHASE_ROWS: PhaseRow[] = [
  { phase: 'Fase 0', module: 'Pondasi Monorepo, Infra Lokal & UI Shell', status: 'done' },
  {
    phase: 'Fase 1',
    module: 'Skema PostgreSQL 35+ Tabel, Partial/GIN Index & Seeder 33 Unit',
    status: 'next',
  },
  {
    phase: 'Fase 2',
    module: 'Better Auth, RBAC Warek I/II & Senat, Audit Trail & Master Data',
    status: 'planned',
  },
  {
    phase: 'Fase 3',
    module: 'Core File Engine, Penomoran Atomik & Stempel PDF/DOCX/QR',
    status: 'planned',
  },
  {
    phase: 'Fase 4',
    module: 'E-Arsip & Tata Kelola Naskah Dinas (Multi-Step Approval + TTD Basah)',
    status: 'planned',
  },
];

const phaseColumns: ColumnDef<DmsTableFeatures, PhaseRow, unknown>[] = [
  {
    accessorKey: 'phase',
    header: 'Tahap',
    cell: ({ row }) => <span className="font-medium">{row.original.phase}</span>,
  },
  {
    accessorKey: 'module',
    header: 'Cakupan Modul',
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => {
      const s = row.original.status;
      if (s === 'done') return <StatusBadge label="Selesai" tone="success" />;
      if (s === 'next') return <StatusBadge label="Berikutnya" tone="info" />;
      return <StatusBadge label="Terjadwal" tone="neutral" />;
    },
  },
];

export function FoundationOverview() {
  const healthQuery = useApiHealthQuery();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const apiOnline = healthQuery.data?.success === true;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard Pondasi DMS UNIVBI"
        description="Monorepo Feature-Based Modular Monolith — TanStack Start + Hono RPC + Drizzle + shadcn/ui."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={healthQuery.isFetching}
              onClick={() => void healthQuery.refetch()}
            >
              <RefreshCw className={healthQuery.isFetching ? 'animate-spin' : ''} />
              Cek Koneksi API
            </Button>
            <Button size="sm" onClick={() => setConfirmOpen(true)}>
              Uji Dialog Native
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Koneksi Hono RPC API</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-1.5">
            {healthQuery.isPending ? (
              <StatusBadge label="Memeriksa..." tone="info" />
            ) : apiOnline ? (
              <StatusBadge label="Terhubung (Healthy)" tone="success" />
            ) : (
              <StatusBadge label="API Belum Aktif" tone="warning" />
            )}
            <p className="text-xs text-muted-foreground">
              {apiOnline && healthQuery.data?.success
                ? `Uptime: ${healthQuery.data.data.uptimeSeconds}s (${healthQuery.data.data.environment})`
                : 'Jalankan `pnpm dev` agar server API aktif di port 4000.'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Role Fungsional Final</CardTitle>
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-bold">{ROLE_NAMES.length} Role</div>
            <p className="text-xs text-muted-foreground">
              Terpisah tegas: rektor, warek_1, warek_2, ketua_senat, spmi, humas, dekan, kaprodi.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Domain Kewenangan</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-bold">{CATEGORY_DOMAINS.length} Domain</div>
            <p className="text-xs text-muted-foreground">
              Siap untuk isolasi ketat 33 unit tree & ConfidentialGuard pada Fase 1–2.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            Roadmap Implementasi Modul
          </CardTitle>
          <CardDescription>
            Demonstrasi komponen reusable ServerDataTable (TanStack Table v9) untuk seluruh modul.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ServerDataTable
            caption="Daftar tahap implementasi DMS UNIVBI"
            columns={phaseColumns}
            data={PHASE_ROWS}
            page={1}
            limit={10}
            total={PHASE_ROWS.length}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Konfirmasi Komponen Dialog Native"
        description="Dialog ini menggunakan elemen HTML <dialog> native dengan top-layer, pengembalian fokus otomatis, dan penutupan via Esc atau klik luar."
        confirmLabel="Mengerti"
        cancelLabel="Tutup"
        onConfirm={() => setConfirmOpen(false)}
      />
    </div>
  );
}
