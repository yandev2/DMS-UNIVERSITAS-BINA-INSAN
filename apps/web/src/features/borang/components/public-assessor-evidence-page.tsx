import { Link } from '@tanstack/react-router';
import { ArrowLeft, Download, Eye, ShieldAlert } from 'lucide-react';
import { FilePreviewPanel } from '@/components/shared/file-preview-panel';
import { PublicShell } from '@/components/shared/public-shell';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  getPublicEvidenceDownloadUrl,
  getPublicEvidenceStreamUrl,
  PortalApiError,
  usePublicEvidenceDetailQuery,
} from '../api';

export function PublicAssessorEvidencePage({ uuid }: { uuid: string }) {
  const detailQuery = usePublicEvidenceDetailQuery(uuid);

  if (detailQuery.isPending) {
    return (
      <PublicShell>
        <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">
          Memuat bukti borang akreditasi...
        </div>
      </PublicShell>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const err = detailQuery.error;
    const unitCode =
      err instanceof PortalApiError && typeof err.details?.['unitCode'] === 'string'
        ? err.details['unitCode']
        : null;

    return (
      <PublicShell>
        <div className="flex min-h-[60vh] items-center justify-center p-4">
          <Card className="w-full max-w-md border-destructive/40 bg-destructive/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base text-destructive">
                <ShieldAlert className="h-5 w-5" />
                <span>Akses Bukti Borang Terbatas</span>
              </CardTitle>
              <CardDescription className="text-foreground">
                {err instanceof Error ? err.message : 'Bukti borang tidak ditemukan.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3 text-xs">
              {unitCode ? (
                <Link
                  to="/bukti-borang/unit/$unitCode"
                  params={{ unitCode }}
                  className="font-semibold text-primary hover:underline"
                >
                  Buka Portal Unit {unitCode} untuk Verifikasi Passcode →
                </Link>
              ) : null}
              <Link to="/" className="text-muted-foreground hover:underline">
                Kembali ke Beranda
              </Link>
            </CardContent>
          </Card>
        </div>
      </PublicShell>
    );
  }

  const ev = detailQuery.data;
  const streamUrl = getPublicEvidenceStreamUrl(ev.uuid);
  const downloadUrl = getPublicEvidenceDownloadUrl(ev.uuid);

  return (
    <PublicShell>
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/bukti-borang/unit/$unitCode"
            params={{ unitCode: ev.unit.code }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Dossier {ev.unit.name}</span>
          </Link>

          <a
            href={downloadUrl}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Berkas Resmi</span>
          </a>
        </div>
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge label={ev.categoryLabel} tone="info" />
              {ev.fileExtension ? (
                <StatusBadge label={ev.fileExtension.toUpperCase()} tone="neutral" />
              ) : null}
              {ev.isStamped ? <StatusBadge label="QR Terverifikasi" tone="success" /> : null}
            </div>
            <CardTitle className="pt-1 text-lg">{ev.title}</CardTitle>
            <CardDescription className="font-mono text-xs">
              {ev.referenceNumber ?? 'Tanpa Nomor'} • Unit [{ev.unit.code}] {ev.unit.name}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">Tanggal Terbit</div>
                <div>{ev.issuedDate ?? '-'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Tahun Akademik</div>
                <div>{ev.academicYearName ?? '-'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Statistik Akses</div>
                <div className="inline-flex items-center gap-1.5 text-xs">
                  <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>
                    {ev.viewsCount} lihat • {ev.downloadsCount} unduh
                  </span>
                </div>
              </div>
            </div>

            {ev.description ? (
              <div>
                <div className="text-xs text-muted-foreground">Deskripsi</div>
                <p className="mt-0.5 whitespace-pre-wrap text-sm">{ev.description}</p>
              </div>
            ) : null}

            {ev.criteria.length > 0 ? (
              <div>
                <div className="mb-1.5 text-xs text-muted-foreground">
                  Pemetaan Kriteria Akreditasi
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ev.criteria.map((c) => (
                    <StatusBadge
                      key={c.id}
                      label={`[${c.instrumentSource}] ${c.code} — ${c.name}`}
                      tone="info"
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Pratinjau Dokumen Bukti Fisik</CardTitle>
          </CardHeader>
          <CardContent>
            <FilePreviewPanel
              streamUrl={streamUrl}
              downloadUrl={downloadUrl}
              title={ev.title}
              fileName={ev.fileExtension ? `${ev.title}.${ev.fileExtension}` : ev.title}
              heightClassName="h-[640px]"
            />
          </CardContent>
        </Card>
      </main>
    </PublicShell>
  );
}
