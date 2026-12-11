import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileArchive, RefreshCw, Server, UploadCloud, X } from 'lucide-react';
import { BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES } from '@dms/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  uploadBackupArchiveChunked,
  type BackupUploadProgress,
  type UploadedBackupResult,
} from '@/features/operations/api';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const RSYNC_EXAMPLE_CMD =
  'rsync -avP ./backup-dms-full.zip deploy@IP_VPS:/var/www/dms-universitas-bina-insan/shared/storage/backups/';

export interface BackupUploadCardProps {
  disabled?: boolean;
  onUploaded: (result: UploadedBackupResult) => void;
  onError: (message: string) => void;
  onRefreshArchives: () => void;
}

export function BackupUploadCard({
  disabled = false,
  onUploaded,
  onError,
  onRefreshArchives,
}: BackupUploadCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState<BackupUploadProgress | null>(null);
  const [copiedRsync, setCopiedRsync] = useState(false);

  // Peringatkan pengguna bila hendak menutup/refresh tab saat unggahan multi-GB masih berjalan
  useEffect(() => {
    if (!isUploading) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isUploading]);

  const pickFile = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      onError('Berkas backup eksternal wajib berformat .zip.');
      return;
    }
    setSelectedFile(file);
  };

  const handleStartUpload = async () => {
    if (!selectedFile || isUploading) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsUploading(true);
    setProgress({
      phase: 'init',
      uploadedBytes: 0,
      totalBytes: selectedFile.size,
      chunkIndex: 0,
      totalChunks: Math.ceil(selectedFile.size / BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES),
      percent: 0,
      bytesPerSecond: 0,
    });

    try {
      const result = await uploadBackupArchiveChunked(selectedFile, {
        signal: controller.signal,
        onProgress: (next) => setProgress(next),
      });
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onUploaded(result);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onError('Unggahan arsip backup dibatalkan. Berkas sementara di server telah dibersihkan.');
      } else {
        onError(err instanceof Error ? err.message : 'Gagal mengunggah arsip backup.');
      }
    } finally {
      abortControllerRef.current = null;
      setIsUploading(false);
      setProgress(null);
    }
  };

  const handleCancelUpload = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopyRsync = async () => {
    try {
      await navigator.clipboard.writeText(RSYNC_EXAMPLE_CMD);
      setCopiedRsync(true);
      window.setTimeout(() => setCopiedRsync(false), 2000);
    } catch {
      // Abaikan jika clipboard diblokir browser
    }
  };

  const estimatedChunks = selectedFile
    ? Math.ceil(selectedFile.size / BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES)
    : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UploadCloud className="h-4 w-4 text-primary" />
          Unggah Arsip Backup Eksternal
        </CardTitle>
        <CardDescription>
          Impor berkas <code>.zip</code> dari server lama (maks. 10 GB) menggunakan unggahan
          bertahap 5 MB/bagian agar hemat RAM &amp; aman melewati batas Nginx.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          className="hidden"
          disabled={disabled || isUploading}
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
        />

        {!isUploading ? (
          <div
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label="Pilih atau seret berkas backup .zip"
            onClick={() => {
              if (!disabled) fileInputRef.current?.click();
            }}
            onKeyDown={(e) => {
              if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (disabled) return;
              pickFile(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors ${
              isDragging
                ? 'border-primary bg-primary/5'
                : 'border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/35'
            } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
          >
            <FileArchive className="h-7 w-7 text-primary/80" />
            {selectedFile ? (
              <div className="mt-2 max-w-full space-y-1">
                <p
                  className="truncate text-xs font-semibold text-foreground"
                  title={selectedFile.name}
                >
                  {selectedFile.name}
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  {formatBytes(selectedFile.size)} • {estimatedChunks} bagian (5 MB/bagian)
                </p>
              </div>
            ) : (
              <div className="mt-2 space-y-0.5">
                <p className="text-xs font-medium text-foreground">
                  Klik untuk memilih atau seret arsip <code>.zip</code> ke sini
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Otomatis divalidasi (signature ZIP, anti Zip-Slip, wajib memuat{' '}
                  <code>database.sql</code>)
                </p>
              </div>
            )}
          </div>
        ) : null}

        {/* Inline Progress Card (Opsi A) */}
        {isUploading && progress ? (
          <div className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-foreground">
                  {progress.phase === 'init'
                    ? 'Menyiapkan sesi unggah & memeriksa ruang disk...'
                    : progress.phase === 'verifying'
                      ? 'Memverifikasi integritas ZIP & database.sql...'
                      : `Mengunggah bagian ${progress.chunkIndex} / ${progress.totalChunks}...`}
                </p>
                <p className="truncate text-[11px] tabular-nums text-muted-foreground">
                  {formatBytes(progress.uploadedBytes)} / {formatBytes(progress.totalBytes)}
                  {progress.bytesPerSecond > 0
                    ? ` • ${formatBytes(progress.bytesPerSecond)}/dtk`
                    : ''}
                </p>
              </div>
              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-primary">
                {progress.percent}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary via-info to-primary transition-all duration-200 ease-out motion-reduce:transition-none"
                style={{ width: `${Math.max(4, progress.percent)}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10.5px] text-muted-foreground">
                Auto-retry 3× per bagian aktif bila koneksi tersendat.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 border-destructive/40 px-2.5 text-[11px] text-destructive hover:bg-destructive/10"
                onClick={handleCancelUpload}
              >
                <X className="h-3 w-3" />
                <span>Batalkan</span>
              </Button>
            </div>
          </div>
        ) : null}

        {!isUploading ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              disabled={disabled || !selectedFile}
              onClick={() => void handleStartUpload()}
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Unggah Arsip Backup</span>
            </Button>
            {selectedFile ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              >
                Bersihkan
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* Jalur B: Transfer Langsung Server-to-Server untuk arsip multi-GB */}
        <details className="rounded-md border border-border/80 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground">
            <Server className="h-3.5 w-3.5 text-primary" />
            <span>Arsip sangat besar (&gt; 2 GB) / pindah VPS? Gunakan transfer langsung</span>
          </summary>
          <div className="mt-2 space-y-2 border-t border-border/60 pt-2 leading-relaxed">
            <p>
              Untuk migrasi arsip puluhan GB, transfer langsung antar-server via <code>rsync</code>{' '}
              jauh lebih cepat dan tanpa beban browser. Gunakan nama berkas tanpa spasi (huruf,
              angka, <code>.</code>, <code>_</code>, <code>-</code>, akhiran <code>.zip</code>),
              lalu klik <strong>Segarkan Daftar</strong> dan lakukan Restore dari tabel di samping.
            </p>
            <div className="flex items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-1.5">
              <code className="truncate font-mono text-[10.5px] text-foreground">
                {RSYNC_EXAMPLE_CMD}
              </code>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-6 w-6 shrink-0"
                aria-label="Salin perintah rsync"
                onClick={() => void handleCopyRsync()}
              >
                {copiedRsync ? (
                  <Check className="h-3 w-3 text-success" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-[11px]"
              onClick={onRefreshArchives}
            >
              <RefreshCw className="h-3 w-3" />
              <span>Segarkan Daftar Arsip</span>
            </Button>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
