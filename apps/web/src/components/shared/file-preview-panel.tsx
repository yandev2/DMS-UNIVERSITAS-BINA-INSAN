import { lazy, Suspense, useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const LazyDocxViewer = lazy(() =>
  import('@/components/shared/docx-viewer').then((m) => ({ default: m.DocxViewer })),
);

export type PreviewFileKind = 'pdf' | 'docx' | 'image' | 'unsupported';

export function detectPreviewKind(
  fileName?: string | null,
  mimeType?: string | null,
): PreviewFileKind {
  const mime = (mimeType ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  const name = (fileName ?? '').toLowerCase();

  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.endsWith('.docx')
  ) {
    return 'docx';
  }
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(name)) {
    return 'image';
  }
  return 'unsupported';
}

export function isPreviewableDocument(fileName?: string | null, mimeType?: string | null): boolean {
  return detectPreviewKind(fileName, mimeType) !== 'unsupported';
}

function extractHeaderFileName(disposition: string | null): string | null {
  if (!disposition) return null;
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(disposition);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1].replace(/"/g, '').trim());
  } catch {
    return match[1].replace(/"/g, '').trim();
  }
}

export interface FilePreviewPanelProps {
  /** Endpoint stream berkas (mendukung PDF, DOCX, dan gambar). */
  streamUrl: string;
  /** URL unduh fallback jika format tidak dapat dipratinjau (mis. .doc biner lama). */
  downloadUrl?: string;
  /** Judul aksesibel untuk iframe / gambar. */
  title: string;
  /** Nama berkas (opsional, membantu deteksi jenis & label toolbar). */
  fileName?: string | null;
  /** MIME type berkas (opsional, otomatis diverifikasi ulang dari header HTTP). */
  mimeType?: string | null;
  /** Tinggi viewer PDF/DOCX (default: `h-[580px]`). */
  heightClassName?: string;
  /** Callback opsional saat Blob URL PDF/gambar siap (mis. untuk tombol Buka di Tab Baru). */
  onBlobUrlReady?: (url: string | null) => void;
  className?: string;
}

/**
 * Komponen pratinjau berkas terpusat untuk seluruh DMS UNIVBI.
 * Otomatis merender PDF (iframe Blob), Microsoft Word .docx (`DocxViewer` + Zoom),
 * maupun gambar dalam satu permintaan fetch terautentikasi.
 */
export function FilePreviewPanel({
  streamUrl,
  downloadUrl,
  title,
  fileName,
  mimeType,
  heightClassName = 'h-[580px]',
  onBlobUrlReady,
  className,
}: FilePreviewPanelProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvedKind, setResolvedKind] = useState<PreviewFileKind>('unsupported');
  const [resolvedName, setResolvedName] = useState<string | null>(fileName ?? null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [docxBuffer, setDocxBuffer] = useState<ArrayBuffer | null>(null);

  useEffect(() => {
    let active = true;
    let createdBlobUrl: string | null = null;
    const controller = new AbortController();

    setLoading(true);
    setError(null);
    setBlobUrl(null);
    setDocxBuffer(null);
    onBlobUrlReady?.(null);

    async function loadStream() {
      try {
        const res = await fetch(streamUrl, {
          credentials: 'include',
          signal: controller.signal,
        });
        if (!res.ok) {
          let errMsg = `Gagal memuat pratinjau berkas (HTTP ${res.status})`;
          try {
            const body = (await res.json()) as { error?: { message?: string } };
            if (body.error?.message) errMsg = body.error.message;
          } catch {
            // ignore non-json error body
          }
          throw new Error(errMsg);
        }

        const headerMime = res.headers.get('content-type');
        const headerName = extractHeaderFileName(res.headers.get('content-disposition'));
        const effectiveName = headerName || fileName || null;
        const effectiveMime = headerMime || mimeType || null;

        let kind = detectPreviewKind(effectiveName, effectiveMime);
        const arrayBuffer = await res.arrayBuffer();

        // Fallback deteksi magic bytes jika server mengirim application/octet-stream
        if (kind === 'unsupported' && arrayBuffer.byteLength >= 4) {
          const bytes = new Uint8Array(arrayBuffer.slice(0, 4));
          if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
            kind = 'pdf';
          } else if (
            bytes[0] === 0x50 &&
            bytes[1] === 0x4b &&
            (effectiveName?.toLowerCase().endsWith('.docx') ||
              (mimeType ?? '').toLowerCase().includes('wordprocessingml'))
          ) {
            kind = 'docx';
          }
        }

        if (!active) return;
        setResolvedName(effectiveName);
        setResolvedKind(kind);

        if (kind === 'pdf' || kind === 'image') {
          const blob = new Blob([arrayBuffer], {
            type: kind === 'pdf' ? 'application/pdf' : effectiveMime || 'image/png',
          });
          createdBlobUrl = URL.createObjectURL(blob);
          setBlobUrl(createdBlobUrl);
          onBlobUrlReady?.(createdBlobUrl);
        } else if (kind === 'docx') {
          setDocxBuffer(arrayBuffer);
          onBlobUrlReady?.(null);
        }
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat pratinjau berkas.');
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadStream();

    return () => {
      active = false;
      controller.abort();
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [streamUrl, fileName, mimeType]);

  if (loading) {
    return (
      <div
        className={cn(
          'flex h-64 items-center justify-center rounded-lg border border-border bg-muted/20 text-xs text-muted-foreground',
          className,
        )}
      >
        Memuat pratinjau berkas...
      </div>
    );
  }

  if (error) {
    return <AutoAlert type="error" durationMs={60000} message={error} className={className} />;
  }

  if (resolvedKind === 'pdf' && blobUrl) {
    return (
      <iframe
        title={`Pratinjau ${title}`}
        src={blobUrl}
        className={cn(
          'w-full rounded-lg border border-border bg-white',
          heightClassName,
          className,
        )}
      />
    );
  }

  if (resolvedKind === 'docx' && docxBuffer) {
    return (
      <Suspense
        fallback={
          <div
            className={cn(
              'flex h-64 items-center justify-center rounded-lg border border-border bg-muted/20 text-xs text-muted-foreground',
              className,
            )}
          >
            Memuat penampil dokumen Word (.docx)...
          </div>
        }
      >
        <LazyDocxViewer
          data={docxBuffer}
          fileName={resolvedName ?? title}
          maxHeightClassName={heightClassName.replace(/^h-/, 'max-h-')}
          className={className}
        />
      </Suspense>
    );
  }

  if (resolvedKind === 'image' && blobUrl) {
    return (
      <div
        className={cn(
          'flex items-center justify-center overflow-auto rounded-lg border border-border bg-muted/20 p-4',
          heightClassName.replace(/^h-/, 'max-h-'),
          className,
        )}
      >
        <img src={blobUrl} alt={title} className="max-h-full max-w-full rounded object-contain" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/10 px-6 py-8 text-center',
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <FileText className="h-5 w-5" />
      </div>
      <div className="mt-2.5 text-xs font-semibold text-foreground">
        Format Berkas Belum Mendukung Pratinjau Langsung
      </div>
      <p className="mt-1 max-w-md text-xs text-muted-foreground">
        Pratinjau langsung di browser mendukung format <strong>.PDF</strong> dan{' '}
        <strong>.DOCX</strong>. Untuk format lama seperti <code>.doc</code>, silakan unduh berkas
        untuk membukanya di Microsoft Word atau LibreOffice.
      </p>
      {downloadUrl ? (
        <a href={downloadUrl} className="mt-3">
          <Button size="sm">
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Berkas</span>
          </Button>
        </a>
      ) : null}
    </div>
  );
}
