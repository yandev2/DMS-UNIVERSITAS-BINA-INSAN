import { useState, type ReactNode } from 'react';
import { Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { FormDialog } from '@/components/shared/form-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface TableFilterBarProps {
  /** Nilai pencarian teks utama (opsional). */
  searchValue?: string;
  /** Callback saat teks pencarian berubah. */
  onSearchChange?: (value: string) => void;
  /** Placeholder input pencarian. */
  searchPlaceholder?: string;
  /** Jumlah filter aktif saat ini (untuk menampilkan badge & tombol Reset). */
  activeFilterCount: number;
  /** Callback untuk mengembalikan semua filter ke kondisi awal. */
  onReset: () => void;
  /** Label ringkasan hasil (opsional, mis. "12 dari 33 unit"). */
  resultSummary?: string;
  /** Kontrol inline tambahan opsional (mis. tombol aksi khusus). */
  children?: ReactNode;
  /** Konten form filter di dalam Modal (standar terpusat seperti tabel Dokumen). */
  filterModalContent?: ReactNode;
  /** Judul modal filter. */
  filterModalTitle?: string;
  /** Deskripsi modal filter. */
  filterModalDescription?: string;
  /** Jumlah filter aktif di dalam modal (untuk badge pada tombol Filter). */
  filterModalCount?: number;
  /** Lebar modal filter (default: max-w-3xl). */
  filterModalWidthClassName?: string;
  /** Callback khusus reset filter di dalam modal (fallback ke onReset). */
  onResetModalFilters?: () => void;
  className?: string;
}

/**
 * Toolbar filter tabel terstandar untuk seluruh halaman daftar data DMS UNIVBI.
 * Mendukung pencarian teks, tombol Filter berbasis Modal (`FormDialog`),
 * indikator jumlah filter aktif, dan tombol Reset satu klik.
 */
export function TableFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  activeFilterCount,
  onReset,
  resultSummary,
  children,
  filterModalContent,
  filterModalTitle = 'Filter Data',
  filterModalDescription = 'Sesuaikan kriteria penyaringan data pada tabel.',
  filterModalCount = 0,
  filterModalWidthClassName = 'max-w-3xl',
  onResetModalFilters,
  className,
}: TableFilterBarProps) {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <>
      <div
        role="search"
        aria-label="Filter tabel"
        className={cn('rounded-lg border border-border bg-card/80 p-3 shadow-2xs', className)}
      >
        <div className="flex flex-wrap items-center gap-2">
          {onSearchChange !== undefined ? (
            <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                inputMode="search"
                name="table-search"
                aria-label={searchPlaceholder}
                value={searchValue ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-9 pl-8 pr-8 text-xs"
              />
              {searchValue ? (
                <button
                  type="button"
                  aria-label="Hapus kata kunci pencarian"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          ) : null}

          {filterModalContent ? (
            <Button
              type="button"
              variant={filterModalCount > 0 ? 'default' : 'outline'}
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => setModalOpen(true)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter</span>
              {filterModalCount > 0 ? (
                <span className="ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded bg-background/20 px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums">
                  {filterModalCount}
                </span>
              ) : null}
            </Button>
          ) : null}

          {children}

          <div className="ml-auto flex items-center gap-2">
            {resultSummary ? (
              <span className="hidden text-xs text-muted-foreground md:inline">
                {resultSummary}
              </span>
            ) : null}

            {activeFilterCount > 0 ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <Filter className="h-3 w-3" />
                  {activeFilterCount} filter aktif
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={onReset}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {filterModalContent ? (
        <FormDialog
          open={modalOpen}
          onOpenChange={setModalOpen}
          title={filterModalTitle}
          description={filterModalDescription}
          widthClassName={filterModalWidthClassName}
        >
          <div className="space-y-4">
            {filterModalContent}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => (onResetModalFilters ?? onReset)()}
                disabled={filterModalCount === 0}
              >
                Reset Semua Filter
              </Button>
              <Button type="button" size="sm" onClick={() => setModalOpen(false)}>
                Terapkan Filter{resultSummary ? ` (${resultSummary})` : ''}
              </Button>
            </div>
          </div>
        </FormDialog>
      ) : null}
    </>
  );
}
