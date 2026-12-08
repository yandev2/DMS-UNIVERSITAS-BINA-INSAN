import { useId } from 'react';
import {
  stockFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type StockFeatures,
} from '@tanstack/react-table';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type DmsTableFeatures = StockFeatures;

export interface ServerDataTableProps<TData extends RowData> {
  caption: string;
  columns: ColumnDef<DmsTableFeatures, TData, unknown>[];
  data: TData[];
  page: number;
  limit: number;
  total: number;
  isLoading?: boolean;
  emptyMessage?: string;
  onPageChange?: (nextPage: number) => void;
}

/**
 * Tabel data server-side reusable berbasis TanStack Table v9 + semantik aksesibel.
 * Mendukung sticky header dan scroll keyboard (tabIndex=0, role="region").
 */
export function ServerDataTable<TData extends RowData>({
  caption,
  columns,
  data,
  page,
  limit,
  total,
  isLoading = false,
  emptyMessage = 'Belum ada data untuk ditampilkan.',
  onPageChange,
}: ServerDataTableProps<TData>) {
  const captionId = useId();
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const table = useTable<DmsTableFeatures, TData>({
    features: stockFeatures,
    data,
    columns,
    manualPagination: true,
    pageCount: totalPages,
  });

  return (
    <div className="space-y-3">
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="dms-table-wrapper rounded-lg border border-border bg-card shadow-xs"
      >
        <table className="w-full border-collapse text-left text-xs">
          <caption id={captionId} className="sr-only">
            {caption}
          </caption>
          <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur-xs">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} scope="col" className="whitespace-nowrap px-3.5 py-2.5">
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  Memuat data...
                </td>
              </tr>
            ) : table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-muted/40">
                  {row.getAllCells().map((cell) => (
                    <td
                      key={cell.id}
                      className="px-3.5 py-2.5 align-middle text-xs text-foreground"
                    >
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col items-center justify-between gap-2 text-xs text-muted-foreground sm:flex-row">
        <div>
          Menampilkan halaman <strong className="text-foreground">{page}</strong> dari{' '}
          <strong className="text-foreground">{totalPages}</strong> (total{' '}
          <strong className="text-foreground">{total}</strong> data)
        </div>
        {onPageChange ? (
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft />
              Sebelumnya
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => onPageChange(page + 1)}
            >
              Berikutnya
              <ChevronRight />
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
