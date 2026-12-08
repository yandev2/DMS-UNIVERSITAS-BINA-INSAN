import { useState } from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import { Diff, Eye, RefreshCw } from 'lucide-react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuditLogsQuery, type AuditLogItem } from '@/features/operations/api';

function formatJsonValue(val: unknown): string {
  if (val === undefined) return '—';
  if (val === null) return 'null';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  return JSON.stringify(val, null, 2);
}

interface VisualDiffDialogProps {
  log: AuditLogItem | null;
  onClose: () => void;
}

function VisualDiffDialog({ log, onClose }: VisualDiffDialogProps) {
  const oldValues = log?.attributeChanges?.old ?? {};
  const newValues = log?.attributeChanges?.attributes ?? {};
  const diffKeys = Array.from(
    new Set([...Object.keys(oldValues), ...Object.keys(newValues)]),
  ).sort();

  return (
    <FormDialog
      open={log !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Visual Diff Forensik #${log?.id ?? ''}`}
      description={
        log
          ? `${log.logName} • ${log.event} • ${new Date(log.createdAt).toLocaleString('id-ID')}`
          : ''
      }
      widthClassName="max-w-3xl"
    >
      {log ? (
        <div className="space-y-4">
          <div className="grid gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs sm:grid-cols-2">
            <div>
              <span className="text-muted-foreground">Deskripsi: </span>
              <span className="font-medium text-foreground">{log.description}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Pelaku: </span>
              <span className="font-medium text-foreground">
                {log.causerName
                  ? `${log.causerName} (${log.causerEmail ?? '-'})`
                  : 'Sistem / Publik'}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Subjek: </span>
              <span className="font-mono text-foreground">
                {log.subjectType ? `${log.subjectType}#${log.subjectId ?? '-'}` : '-'}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">IP Address: </span>
              <span className="font-mono text-foreground">{log.ipAddress ?? '-'}</span>
            </div>
            {log.userAgent ? (
              <div className="sm:col-span-2">
                <span className="text-muted-foreground">User-Agent: </span>
                <span className="break-all font-mono text-[11px] text-foreground">
                  {log.userAgent}
                </span>
              </div>
            ) : null}
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold">
              Perbandingan Perubahan Atribut (Old vs New)
            </h3>
            {diffKeys.length === 0 ? (
              <p className="rounded border border-border p-3 text-xs text-muted-foreground">
                Tidak ada perubahan atribut terstruktur pada entri log ini.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-md border border-border text-xs">
                <div className="grid grid-cols-12 bg-muted/50 px-3 py-2 font-medium text-muted-foreground">
                  <div className="col-span-3">Kolom</div>
                  <div className="col-span-4">Sebelum (Old)</div>
                  <div className="col-span-5">Sesudah (New)</div>
                </div>
                {diffKeys.map((key) => {
                  const beforeStr = formatJsonValue(oldValues[key]);
                  const afterStr = formatJsonValue(newValues[key]);
                  const changed = beforeStr !== afterStr;
                  return (
                    <div
                      key={key}
                      className={`grid grid-cols-12 gap-2 px-3 py-2 ${changed ? 'bg-warning-bg/35' : ''}`}
                    >
                      <div className="col-span-3 break-all font-mono font-medium">{key}</div>
                      <div className="col-span-4 whitespace-pre-wrap break-words font-mono text-destructive-fg">
                        {beforeStr}
                      </div>
                      <div className="col-span-5 whitespace-pre-wrap break-words font-mono text-success-fg">
                        {afterStr}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {log.properties && Object.keys(log.properties).length > 0 ? (
            <div>
              <h3 className="mb-1.5 text-xs font-semibold">Metadata Properties</h3>
              <pre className="max-h-48 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
                {JSON.stringify(log.properties, null, 2)}
              </pre>
            </div>
          ) : null}

          <div className="flex justify-end pt-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Tutup
            </Button>
          </div>
        </div>
      ) : null}
    </FormDialog>
  );
}

export function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [logName, setLogName] = useState('');
  const [event, setEvent] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const logsQuery = useAuditLogsQuery({
    page,
    limit: 20,
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(logName.trim() ? { logName: logName.trim() } : {}),
    ...(event.trim() ? { event: event.trim() } : {}),
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
  });

  const items = logsQuery.data?.data ?? [];
  const meta = logsQuery.data?.meta;

  const modalFilterCount =
    (logName.trim() ? 1 : 0) + (event.trim() ? 1 : 0) + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0);

  const resetAllFilters = () => {
    setQ('');
    setLogName('');
    setEvent('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const columns: ColumnDef<DmsTableFeatures, AuditLogItem, unknown>[] = [
    {
      id: 'createdAt',
      header: 'Waktu',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {new Date(row.original.createdAt).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      id: 'moduleEvent',
      header: 'Modul / Event',
      cell: ({ row }) => (
        <div className="text-xs">
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono font-medium">
            {row.original.logName}
          </span>
          <div className="mt-0.5 text-[11px] text-muted-foreground">{row.original.event}</div>
        </div>
      ),
    },
    {
      id: 'description',
      header: 'Deskripsi',
      cell: ({ row }) => (
        <div className="max-w-md text-xs">
          <div className="line-clamp-2 text-foreground">{row.original.description}</div>
          {row.original.subjectType ? (
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              {row.original.subjectType}#{row.original.subjectId ?? '-'}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      id: 'causer',
      header: 'Pelaku / IP',
      cell: ({ row }) => (
        <div className="text-xs">
          <div className="font-medium text-foreground">
            {row.original.causerName ?? 'Sistem / Publik'}
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {row.original.ipAddress ?? '-'}
          </div>
        </div>
      ),
    },
    {
      id: 'actions',
      header: () => <div className="text-right">Aksi</div>,
      cell: ({ row }) => {
        const log = row.original;
        const hasDiff = Boolean(log.attributeChanges?.old || log.attributeChanges?.attributes);
        return (
          <div className="flex justify-end">
            <TableRowActions
              actions={[
                {
                  key: 'diff',
                  label: hasDiff ? 'Lihat Diff' : 'Detail',
                  icon: hasDiff ? Diff : Eye,
                  tone: hasDiff ? 'primary' : 'default',
                  showLabel: true,
                  onClick: () => setSelectedLog(log),
                },
              ]}
            />
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Trail Forensik (Append-Only)"
        description="Rekam jejak permanen seluruh perubahan data, autentikasi, ekspor, dan pemeliharaan sistem lengkap dengan Visual Diff."
        actions={
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={logsQuery.isFetching}
            onClick={() => void logsQuery.refetch()}
          >
            <RefreshCw className={`h-4 w-4 ${logsQuery.isFetching ? 'animate-spin' : ''}`} />
            Segarkan
          </Button>
        }
      />

      <TableFilterBar
        searchValue={q}
        onSearchChange={(val) => {
          setQ(val);
          setPage(1);
        }}
        searchPlaceholder="Cari deskripsi, pelaku, atau IP..."
        activeFilterCount={(q.trim() ? 1 : 0) + modalFilterCount}
        onReset={resetAllFilters}
        resultSummary={meta ? `${meta.total} log` : undefined}
        filterModalTitle="Filter Audit Trail Forensik"
        filterModalDescription="Saring catatan aktivitas berdasarkan modul, jenis event, dan rentang tanggal."
        filterModalCount={modalFilterCount}
        filterModalWidthClassName="max-w-2xl"
        filterModalContent={
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Nama Modul</Label>
              <Input
                value={logName}
                onChange={(e) => {
                  setLogName(e.target.value);
                  setPage(1);
                }}
                placeholder="mis: document_audit, auth, system_backup"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Jenis Event</Label>
              <Input
                value={event}
                onChange={(e) => {
                  setEvent(e.target.value);
                  setPage(1);
                }}
                placeholder="mis: created, updated, deleted"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Dari Tanggal</Label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Sampai Tanggal</Label>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        }
      />

      {logsQuery.isError ? (
        <div className="rounded border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {logsQuery.error.message}
        </div>
      ) : null}

      <ServerDataTable
        caption="Daftar Log Audit Forensik"
        columns={columns}
        data={items}
        page={meta?.page ?? 1}
        limit={meta?.limit ?? 20}
        total={meta?.total ?? items.length}
        isLoading={logsQuery.isPending}
        emptyMessage="Tidak ada catatan log yang sesuai filter."
        onPageChange={setPage}
      />

      <VisualDiffDialog log={selectedLog} onClose={() => setSelectedLog(null)} />
    </div>
  );
}
