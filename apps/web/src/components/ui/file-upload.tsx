import { useEffect } from 'react';
import { FileText, ImageUp, UploadCloud, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatBytes, useFileUpload } from '@/hooks/use-file-upload';
import { cn } from '@/lib/utils';

export interface FileUploadProps {
  id?: string;
  accept?: string;
  maxSizeMB?: number;
  value?: File | null;
  onChange?: (file: File | null) => void;
  /** Mode multi-berkas (misal galeri foto berita). */
  multiple?: boolean;
  onFilesChange?: (files: File[]) => void;
  label?: string;
  hint?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Komponen File Upload berbasis `@shadcnuikit/file-upload1` (drag & drop + browse + preview gambar/dokumen).
 */
export function FileUpload({
  id,
  accept,
  maxSizeMB = 25,
  value,
  onChange,
  multiple = false,
  onFilesChange,
  label = 'Tarik berkas ke sini atau klik untuk memilih',
  hint,
  disabled = false,
  compact = false,
  className,
}: FileUploadProps) {
  const maxSize = maxSizeMB * 1024 * 1024;
  const isImageAccept = Boolean(accept && accept.includes('image'));

  const [
    { files, isDragging, errors },
    {
      handleDragEnter,
      handleDragLeave,
      handleDragOver,
      handleDrop,
      openFileDialog,
      removeFile,
      clearFiles,
      getInputProps,
    },
  ] = useFileUpload({
    accept: accept ?? '*',
    maxSize,
    multiple,
    onFilesChange: (next) => {
      const rawFiles = next.map((item) => item.file).filter((f): f is File => f instanceof File);
      if (multiple) {
        onFilesChange?.(rawFiles);
      } else {
        onChange?.(rawFiles[0] ?? null);
      }
    },
  });

  // Sinkronkan ketika parent mereset value menjadi null
  useEffect(() => {
    if (!multiple && value === null && files.length > 0) {
      clearFiles();
    }
  }, [value, multiple, files.length, clearFiles]);

  const firstItem = files[0];
  const activeFile = firstItem?.file instanceof File ? firstItem.file : (value ?? null);
  const previewUrl = firstItem?.preview ?? null;

  const EmptyIcon = isImageAccept ? ImageUp : UploadCloud;

  return (
    <div className={cn('w-full space-y-1.5', className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => {
          if (!disabled) openFileDialog();
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openFileDialog();
          }
        }}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        data-dragging={isDragging || undefined}
        aria-disabled={disabled || undefined}
        aria-label={activeFile ? 'Ganti berkas' : label}
        className={cn(
          'relative flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-input bg-background/50 text-center transition-colors outline-none',
          'hover:border-primary/50 hover:bg-accent/35 data-[dragging=true]:border-primary data-[dragging=true]:bg-primary/10',
          'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40',
          compact ? 'min-h-[112px] px-4 py-4' : 'min-h-[148px] px-5 py-5',
          disabled && 'pointer-events-none opacity-55',
        )}
      >
        <input {...getInputProps({ id, disabled })} className="sr-only" aria-label={label} />

        {multiple && files.length > 0 ? (
          <div className="flex w-full flex-col items-center gap-2">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {files.map((item) => {
                const f = item.file;
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-xs shadow-2xs"
                  >
                    {item.preview ? (
                      <img
                        src={item.preview}
                        alt={f.name}
                        className="h-8 w-8 rounded object-cover"
                      />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                    )}
                    <div className="max-w-[160px]">
                      <div className="truncate font-medium text-foreground">{f.name}</div>
                      <div className="text-[10px] text-muted-foreground">{formatBytes(f.size)}</div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Hapus ${f.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFile(item.id);
                      }}
                      className="rounded p-0.5 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Klik atau tarik lagi untuk menambah berkas
            </p>
          </div>
        ) : previewUrl ? (
          <div className="flex w-full min-w-0 flex-col items-center gap-2">
            <img
              src={previewUrl}
              alt={activeFile?.name ?? 'Pratinjau gambar'}
              className="mx-auto max-h-28 max-w-full rounded-lg object-contain"
            />
            {activeFile ? (
              <p className="w-full truncate px-2 text-xs font-medium text-foreground">
                {activeFile.name}{' '}
                <span className="font-normal text-muted-foreground">
                  ({formatBytes(activeFile.size)})
                </span>
              </p>
            ) : null}
          </div>
        ) : activeFile ? (
          <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-left">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <FileText className="h-4 w-4" />
            </span>
            <div className="min-w-0 max-w-[260px]">
              <p className="truncate text-xs font-semibold text-foreground">{activeFile.name}</p>
              <p className="text-[11px] text-muted-foreground">
                {formatBytes(activeFile.size)} • Klik untuk mengganti berkas
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-input bg-card text-muted-foreground shadow-2xs">
              <EmptyIcon className="h-4 w-4" />
            </div>
            <div className="space-y-0.5 text-xs">
              <p className="font-medium text-foreground">{label}</p>
              <p className="text-[11px] text-muted-foreground">
                {hint ?? `${accept ? `Format: ${accept} • ` : ''}Maksimal ${maxSizeMB}MB`}
              </p>
            </div>
          </div>
        )}

        {!multiple && activeFile ? (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="absolute right-2.5 top-2.5 h-7 w-7 rounded-md"
            onClick={(event) => {
              event.stopPropagation();
              if (firstItem) {
                removeFile(firstItem.id);
              } else {
                onChange?.(null);
              }
            }}
            aria-label="Hapus berkas"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        ) : null}
      </div>

      {errors.length > 0 ? (
        <p className="text-xs text-destructive" role="alert">
          {errors[0]}
        </p>
      ) : null}
    </div>
  );
}
