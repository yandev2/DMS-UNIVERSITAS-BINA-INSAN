import { useEffect, useRef, useState } from 'react';
import { FileText, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface DocxViewerProps {
  /** URL stream berkas .docx (opsional jika `data` sudah disediakan). */
  streamUrl?: string;
  /** ArrayBuffer berkas .docx yang sudah diunduh (menghindari fetch ganda). */
  data?: ArrayBuffer | null;
  /** Nama berkas untuk ditampilkan di toolbar pratinjau. */
  fileName?: string | null;
  /** Kelas tinggi container scroll (default: `max-h-[600px]`). */
  maxHeightClassName?: string;
  className?: string;
}

/**
 * Komponen terpusat pratinjau Microsoft Word (.docx) langsung di browser menggunakan `docx-preview`.
 * Dimuat secara dinamis agar aman saat SSR TanStack Start, dilengkapi kontrol Zoom (50%–150%).
 */
export function DocxViewer({
  streamUrl,
  data,
  fileName,
  maxHeightClassName = 'max-h-[600px]',
  className,
}: DocxViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadAndRender() {
      setStatus('loading');
      setErrorText(null);

      try {
        let arrayBuffer: ArrayBuffer;
        if (data) {
          arrayBuffer = data.slice(0);
        } else if (streamUrl) {
          const res = await fetch(streamUrl, {
            credentials: 'include',
            signal: controller.signal,
          });
          if (!res.ok) {
            throw new Error(`Gagal memuat berkas Word (HTTP ${res.status})`);
          }
          arrayBuffer = await res.arrayBuffer();
        } else {
          throw new Error('Sumber berkas Word (.docx) tidak tersedia.');
        }

        if (cancelled || !containerRef.current) return;

        const docxPreview = await import('docx-preview');
        if (cancelled || !containerRef.current) return;

        containerRef.current.innerHTML = '';
        await docxPreview.renderAsync(arrayBuffer, containerRef.current, undefined, {
          className: 'dms-docx-preview',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          useBase64URL: true,
        });

        if (!cancelled) setStatus('ready');
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setErrorText(err instanceof Error ? err.message : 'Gagal merender pratinjau Word (.docx)');
        setStatus('error');
      }
    }

    void loadAndRender();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [streamUrl, data]);

  return (
    <div
      className={cn('overflow-hidden rounded-lg border border-border bg-card shadow-xs', className)}
    >
      {/* Toolbar Pratinjau Word */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/70 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary/15 text-primary">
            <FileText className="h-3.5 w-3.5" />
          </span>
          <span className="truncate font-semibold text-foreground">
            {fileName || 'Pratinjau Microsoft Word (.DOCX)'}
          </span>
          <span className="hidden rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-primary sm:inline">
            DOCX
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            title="Perkecil"
            aria-label="Perkecil pratinjau"
            disabled={zoom <= 50 || status !== 'ready'}
            onClick={() => setZoom((z) => Math.max(50, z - 10))}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="min-w-[44px] text-center font-mono text-[11px] font-semibold tabular-nums text-foreground">
            {zoom}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            title="Perbesar"
            aria-label="Perbesar pratinjau"
            disabled={zoom >= 150 || status !== 'ready'}
            onClick={() => setZoom((z) => Math.min(150, z + 10))}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          {zoom !== 100 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title="Reset 100%"
              aria-label="Reset zoom ke 100%"
              onClick={() => setZoom(100)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {status === 'loading' ? (
        <div className="flex h-64 items-center justify-center bg-muted/20 p-6 text-center text-xs text-muted-foreground">
          Merender pratinjau Microsoft Word (.docx)...
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="p-4">
          <AutoAlert
            type="error"
            durationMs={60000}
            message={
              errorText ?? 'Pratinjau Word tidak tersedia. Gunakan tombol Unduh Berkas di atas.'
            }
          />
        </div>
      ) : null}

      <div
        className={cn(
          'dms-scroll-smooth overflow-auto bg-muted/75 p-4',
          maxHeightClassName,
          status === 'ready' ? 'block' : 'hidden',
        )}
      >
        <div
          style={{
            zoom: `${zoom}%`,
          }}
          className="mx-auto w-fit"
        >
          <div
            ref={containerRef}
            className="[&_.dms-docx-preview-wrapper]:bg-transparent [&_.dms-docx-preview-wrapper]:p-0 [&_.dms-docx-preview]:shadow-md"
          />
        </div>
      </div>
    </div>
  );
}
