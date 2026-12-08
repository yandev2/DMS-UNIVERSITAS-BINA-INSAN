import { useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { Download, FileCheck2, Search } from 'lucide-react';
import { PublicShell } from '@/components/shared/public-shell';
import { StatusBadge, type StatusTone } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getPublicPermitDownloadUrl, useTrackPublicPermitQuery } from '../api';

function stageTone(stage: string): StatusTone {
  switch (stage) {
    case 'published':
      return 'success';
    case 'waiting_signature':
    case 'queued':
      return 'warning';
    case 'rejected':
      return 'danger';
    default:
      return 'info';
  }
}

export function PublicPermitStatusPage({
  initialCode = '',
  initialNim = '',
}: {
  initialCode?: string;
  initialNim?: string;
}) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [nimInput, setNimInput] = useState(initialNim);
  const [queryCode, setQueryCode] = useState(initialCode);
  const [queryNim, setQueryNim] = useState(initialNim);

  const trackQuery = useTrackPublicPermitQuery(queryCode, queryNim);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setQueryCode(codeInput.trim());
    setQueryNim(nimInput.trim());
  };

  return (
    <PublicShell>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Pelacakan Izin Penelitian Mahasiswa
            </h1>
            <p className="text-xs text-muted-foreground">
              Pantau progres verifikasi dan unduh surat izin penelitian resmi yang telah terbit.
            </p>
          </div>
          <Link to="/izin-penelitian">
            <Button variant="outline" size="sm">
              <FileCheck2 />
              Ajukan Permohonan Baru
            </Button>
          </Link>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Search className="h-5 w-5 text-primary" />
              <span>Cek Status Permohonan Izin Penelitian</span>
            </CardTitle>
            <CardDescription>
              Masukkan Kode Permohonan (
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
                IP-YYYYMM-XXXX
              </code>
              ) dan NIM Anda untuk melihat progres verifikasi atau mengunduh surat resmi yang sudah
              terbit.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSearch} className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1 sm:col-span-5">
                <Label htmlFor="st-code">Kode Permohonan *</Label>
                <Input
                  id="st-code"
                  placeholder="IP-202612-0001"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-4">
                <Label htmlFor="st-nim">NIM *</Label>
                <Input
                  id="st-nim"
                  placeholder="230101001"
                  value={nimInput}
                  onChange={(e) => setNimInput(e.target.value)}
                  required
                />
              </div>
              <div className="flex items-end sm:col-span-3">
                <Button type="submit" className="w-full" disabled={trackQuery.isFetching}>
                  {trackQuery.isFetching ? 'Mencari...' : 'Lacak'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {trackQuery.isError ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            {trackQuery.error instanceof Error
              ? trackQuery.error.message
              : 'Data permohonan tidak ditemukan.'}
          </div>
        ) : null}

        {trackQuery.data ? (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="font-mono text-base">
                    {trackQuery.data.requestCode}
                  </CardTitle>
                  <CardDescription>
                    {trackQuery.data.studentName} • NIM {trackQuery.data.nim}
                  </CardDescription>
                </div>
                <StatusBadge
                  label={trackQuery.data.stageLabel}
                  tone={stageTone(trackQuery.data.stage)}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-xs text-muted-foreground">Program Studi</div>
                  <div className="font-medium">
                    [{trackQuery.data.prodiCode}] {trackQuery.data.prodiName}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Nomor Surat Resmi</div>
                  <div className="font-mono font-semibold text-primary">
                    {trackQuery.data.letterNumber ?? 'Belum diterbitkan'}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-xs text-muted-foreground">Lokasi / Tujuan Penelitian</div>
                  <div>{trackQuery.data.researchLocation}</div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-xs text-muted-foreground">Judul Penelitian</div>
                  <div>{trackQuery.data.researchTitle}</div>
                </div>
              </div>

              {trackQuery.data.rejectionReason ? (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <div className="font-semibold">Alasan Penolakan:</div>
                  <p className="mt-1">{trackQuery.data.rejectionReason}</p>
                </div>
              ) : null}

              {trackQuery.data.canDownloadPdf ? (
                <div className="border-t border-border pt-3">
                  <a
                    href={getPublicPermitDownloadUrl(
                      trackQuery.data.requestCode,
                      trackQuery.data.nim,
                    )}
                    className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <Download className="h-4 w-4" />
                    <span>Unduh Surat Izin Penelitian Resmi (PDF)</span>
                  </a>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </main>
    </PublicShell>
  );
}
