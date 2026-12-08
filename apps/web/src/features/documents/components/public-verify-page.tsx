import { AlertTriangle, CheckCircle2, Download, Lock, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FilePreviewPanel } from '@/components/shared/file-preview-panel';
import { PublicShell } from '@/components/shared/public-shell';
import { StatusBadge } from '@/components/shared/status-badge';
import { getPublicVerifyDownloadUrl, getPublicVerifyStreamUrl, usePublicVerifyQuery } from '../api';

export interface PublicVerifyPageProps {
  uuid: string;
}

export function PublicVerifyPage({ uuid }: PublicVerifyPageProps) {
  const verifyQuery = usePublicVerifyQuery(uuid);

  return (
    <PublicShell>
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Verifikasi Keaslian Naskah Dinas
          </h1>
          <p className="text-xs text-muted-foreground">
            Validasi keabsahan dokumen resmi melalui QR Code pangkalan data kampus.
          </p>
        </div>
        {verifyQuery.isPending ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              Memverifikasi keaslian QR dokumen di pangkalan data Universitas Bina Insan...
            </CardContent>
          </Card>
        ) : verifyQuery.isError || !verifyQuery.data ? (
          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                Naskah Tidak Ditemukan
              </CardTitle>
              <CardDescription>
                {verifyQuery.error instanceof Error
                  ? verifyQuery.error.message
                  : 'Kode verifikasi QR tidak terdaftar pada sistem e-Arsip Universitas Bina Insan.'}
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <>
            <Card
              className={
                verifyQuery.data.isAuthentic ? 'border-success-border' : 'border-warning-border'
              }
            >
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    {verifyQuery.data.isAuthentic ? (
                      <CheckCircle2 className="h-5 w-5 text-[var(--success-fg)]" />
                    ) : (
                      <ShieldCheck className="h-5 w-5 text-[var(--warning-fg)]" />
                    )}
                    {verifyQuery.data.status === 'approved'
                      ? 'Naskah Sah & Terverifikasi'
                      : verifyQuery.data.status === 'archived'
                        ? 'Naskah Sah (Arsip Pasif / Telah Diperbarui)'
                        : 'Naskah Belum Berstatus Disahkan'}
                  </CardTitle>
                  <StatusBadge
                    label={verifyQuery.data.status}
                    tone={verifyQuery.data.isAuthentic ? 'success' : 'warning'}
                  />
                </div>
                <CardDescription>
                  Kode Verifikasi: <span className="font-mono">{verifyQuery.data.uuid}</span>
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <div className="text-xs text-muted-foreground">Judul Naskah</div>
                  <div className="font-medium">{verifyQuery.data.title}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Nomor Resmi</div>
                  <div className="font-mono font-semibold">
                    {verifyQuery.data.documentNumber ?? '-'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Unit Penerbit</div>
                  <div>
                    {verifyQuery.data.unitName} ({verifyQuery.data.unitCode})
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Kategori & Tanggal Terbit</div>
                  <div>
                    {verifyQuery.data.categoryName} • {verifyQuery.data.issuedDate}
                  </div>
                </div>
                {verifyQuery.data.signerName ? (
                  <div>
                    <div className="text-xs text-muted-foreground">Pejabat Pengesah</div>
                    <div className="font-medium">
                      {verifyQuery.data.signerName}
                      {verifyQuery.data.signerPosition
                        ? ` — ${verifyQuery.data.signerPosition}`
                        : ''}
                    </div>
                  </div>
                ) : null}
                {verifyQuery.data.sha256 ? (
                  <div className="sm:col-span-2">
                    <div className="text-xs text-muted-foreground">SHA-256 Integritas Berkas</div>
                    <code className="mt-1 block break-all rounded bg-muted p-2 text-[11px]">
                      {verifyQuery.data.sha256}
                    </code>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {verifyQuery.data.canPreviewOrDownload ? (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="text-sm">Pratinjau Naskah Publik</CardTitle>
                    <CardDescription>
                      Dokumen bervisibilitas publik tersedia untuk dibaca dan diunduh.
                    </CardDescription>
                  </div>
                  <a href={getPublicVerifyDownloadUrl(uuid)}>
                    <Button size="sm">
                      <Download />
                      Unduh Berkas
                    </Button>
                  </a>
                </CardHeader>
                <CardContent>
                  <FilePreviewPanel
                    streamUrl={getPublicVerifyStreamUrl(uuid)}
                    downloadUrl={getPublicVerifyDownloadUrl(uuid)}
                    title={verifyQuery.data.title}
                    heightClassName="h-[600px]"
                  />
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
                  <Lock className="h-5 w-5 shrink-0" />
                  <span>
                    Keaslian metadata naskah telah terkonfirmasi, namun isi berkas bersifat{' '}
                    <strong>{verifyQuery.data.visibility}</strong> sehingga hanya dapat diakses
                    pegawai berwenang melalui Panel Admin.
                  </span>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </main>
    </PublicShell>
  );
}
