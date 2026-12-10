import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  Copy,
  Download,
  FileText,
  Fingerprint,
  Hash,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { FilePreviewPanel } from '@/components/shared/file-preview-panel';
import { PublicShell } from '@/components/shared/public-shell';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ShineBorder } from '@/components/ui/shine-border';
import { usePublicLandingQuery } from '@/features/posts/api';
import { cn } from '@/lib/utils';
import { getPublicVerifyDownloadUrl, getPublicVerifyStreamUrl, usePublicVerifyQuery } from '../api';

export interface PublicVerifyPageProps {
  uuid: string;
}

type SealVariant = 'authentic' | 'warning' | 'invalid';

function formatVerifyDateId(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

function getStatusDisplay(status: string): {
  title: string;
  badgeLabel: string;
  subtitle: string;
} {
  if (status === 'approved') {
    return {
      title: 'Naskah Sah & Terverifikasi',
      badgeLabel: 'Disahkan • Aktif',
      subtitle: 'Tercatat sah dalam pangkalan data naskah dinas resmi kampus.',
    };
  }
  if (status === 'archived') {
    return {
      title: 'Naskah Sah (Arsip Pasif)',
      badgeLabel: 'Sah • Diarsipkan',
      subtitle: 'Naskah asli tercatat sah dan saat ini berstatus arsip pasif / telah diperbarui.',
    };
  }
  return {
    title: 'Naskah Belum Berstatus Disahkan',
    badgeLabel: status,
    subtitle: 'Dokumen ditemukan namun belum mencapai status pengesahan akhir.',
  };
}

function getVisibilityLabel(visibility: string): string {
  if (visibility === 'public') return 'Publik (Terbuka)';
  if (visibility === 'confidential') return 'Rahasia (Confidential)';
  return 'Internal Kampus';
}

/**
 * Segel Verifikasi Resmi beranimasi (rosette SVG + cincin pengaman berputar + ripple halus + centang gambar-ulang saat diklik).
 */
function OfficialVerificationSeal({
  variant,
  pulseKey,
  onTriggerPulse,
}: {
  variant: SealVariant;
  pulseKey: number;
  onTriggerPulse: () => void;
}) {
  const toneVar =
    variant === 'authentic'
      ? 'var(--success)'
      : variant === 'warning'
        ? 'var(--warning)'
        : 'var(--destructive)';
  const fgVar =
    variant === 'authentic'
      ? 'var(--success-fg)'
      : variant === 'warning'
        ? 'var(--warning-fg)'
        : 'var(--destructive-fg)';
  const bgVar =
    variant === 'authentic'
      ? 'var(--success-bg)'
      : variant === 'warning'
        ? 'var(--warning-bg)'
        : 'var(--destructive-bg)';

  return (
    <button
      type="button"
      onClick={onTriggerPulse}
      title="Klik untuk memutar ulang animasi segel verifikasi resmi"
      aria-label="Segel Verifikasi Resmi"
      className="group relative flex h-24 w-24 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Gelombang Ripple Pengesahan */}
      <span
        aria-hidden="true"
        className="dms-verify-ripple pointer-events-none absolute inset-1 rounded-full border-2"
        style={{ borderColor: toneVar }}
      />

      <svg
        viewBox="0 0 120 120"
        className="h-24 w-24 overflow-visible transition-transform duration-300 ease-out group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none"
      >
        {/* Cincin Pengaman Putus-Putus Berputar */}
        <circle
          cx="60"
          cy="60"
          r="54"
          fill="none"
          stroke={toneVar}
          strokeWidth="1.75"
          strokeDasharray="6 5"
          opacity="0.7"
          className="dms-verify-orbit"
        />

        {/* Rosette / Stempel Resmi 12 Sudut */}
        <path
          d="M60 11 L68 18 L79 15 L84 25 L95 27 L96 38 L105 45 L102 56 L108 65 L100 73 L102 84 L91 88 L88 99 L77 99 L70 108 L60 103 L50 108 L43 99 L32 99 L29 88 L18 84 L20 73 L12 65 L18 56 L15 45 L24 38 L25 27 L36 25 L41 15 L52 18 Z"
          fill={bgVar}
          stroke={toneVar}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Lingkaran Inti Segel */}
        <circle
          cx="60"
          cy="60"
          r="33"
          fill="var(--card)"
          stroke={toneVar}
          strokeWidth="1.75"
          opacity="0.96"
        />

        {/* Ikon Inti (Centang / Peringatan / Silang) */}
        {variant === 'authentic' ? (
          <path
            key={pulseKey}
            d="M44 61 L55 72 L77 48"
            fill="none"
            stroke={fgVar}
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="dms-verify-check"
          />
        ) : variant === 'warning' ? (
          <g key={pulseKey} stroke={fgVar} strokeWidth="4.8" strokeLinecap="round">
            <line x1="60" y1="44" x2="60" y2="63" />
            <circle cx="60" cy="74" r="2.2" fill={fgVar} stroke="none" />
          </g>
        ) : (
          <g key={pulseKey} stroke={fgVar} strokeWidth="4.8" strokeLinecap="round">
            <line x1="48" y1="48" x2="72" y2="72" />
            <line x1="72" y1="48" x2="48" y2="72" />
          </g>
        )}
      </svg>
    </button>
  );
}

export function PublicVerifyPage({ uuid }: PublicVerifyPageProps) {
  const verifyQuery = usePublicVerifyQuery(uuid);
  const landingQuery = usePublicLandingQuery();
  const [copiedField, setCopiedField] = useState<'uuid' | 'number' | 'sha256' | null>(null);
  const [sealPulseKey, setSealPulseKey] = useState(0);

  const universityName =
    landingQuery.data?.settings?.universityName?.trim() || 'Universitas Bina Insan';

  const copyValue = (field: 'uuid' | 'number' | 'sha256', value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((curr) => (curr === field ? null : curr));
      }, 2000);
    });
  };

  return (
    <PublicShell>
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:py-10">
        {/* Kop Halaman Resmi */}
        <div className="flex flex-col gap-1 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
              Otentikasi Naskah Resmi • {universityName}
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Verifikasi Keaslian Naskah Dinas
            </h1>
            <p className="text-xs text-muted-foreground">
              Validasi keabsahan dokumen resmi melalui QR Code &amp; sidik kriptografis pangkalan
              data kampus.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 self-start rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground sm:self-auto">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            <span>Pangkalan Data Terverifikasi</span>
          </div>
        </div>

        {verifyQuery.isPending ? (
          <Card className="overflow-hidden border-border">
            <CardContent className="flex flex-col items-center justify-center gap-4 py-16 text-center">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary">
                <span
                  aria-hidden="true"
                  className="dms-verify-ripple absolute inset-0 rounded-full border-2 border-primary"
                />
                <ShieldCheck className="h-8 w-8 animate-pulse" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Memverifikasi Keaslian Naskah Dinas...
                </p>
                <p className="text-xs text-muted-foreground">
                  Mencocokkan kode QR dengan pangkalan data resmi {universityName}.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : verifyQuery.isError || !verifyQuery.data ? (
          <Card className="overflow-hidden border-destructive/40 bg-card shadow-sm">
            <div className="h-1.5 w-full bg-destructive" aria-hidden="true" />
            <CardHeader className="flex flex-col items-center gap-4 py-8 text-center sm:flex-row sm:text-left">
              <OfficialVerificationSeal
                variant="invalid"
                pulseKey={sealPulseKey}
                onTriggerPulse={() => setSealPulseKey((k) => k + 1)}
              />
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded border border-destructive-border bg-destructive-bg px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-destructive-fg">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Verifikasi Gagal</span>
                </div>
                <CardTitle className="text-lg text-destructive-fg">
                  Naskah Tidak Ditemukan
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  {verifyQuery.error instanceof Error
                    ? verifyQuery.error.message
                    : `Kode verifikasi QR tidak terdaftar pada sistem e-Arsip ${universityName}.`}
                </CardDescription>
                <p className="pt-1 font-mono text-[11px] text-muted-foreground">
                  Kode diminta: {uuid}
                </p>
              </div>
            </CardHeader>
          </Card>
        ) : (
          (() => {
            const doc = verifyQuery.data;
            const statusInfo = getStatusDisplay(doc.status);
            const sealVariant: SealVariant = doc.isAuthentic ? 'authentic' : 'warning';

            return (
              <>
                {/* Kartu Sertifikat Verifikasi Resmi */}
                <Card
                  className={cn(
                    'relative overflow-hidden border bg-card shadow-md transition-shadow duration-300 hover:shadow-lg',
                    doc.isAuthentic ? 'border-success-border/70' : 'border-warning-border/70',
                  )}
                >
                  {doc.isAuthentic ? (
                    <>
                      <ShineBorder
                        variant="beam"
                        borderWidth={1.5}
                        duration={7}
                        color="var(--success)"
                        className="opacity-80"
                      />
                      <ShineBorder
                        variant="beam"
                        borderWidth={1.5}
                        duration={7}
                        reverse
                        color="var(--primary)"
                        className="opacity-70"
                      />
                    </>
                  ) : null}

                  {/* Garis Atas Formal Sertifikat */}
                  <div
                    aria-hidden="true"
                    className={cn('h-1.5 w-full', doc.isAuthentic ? 'bg-success' : 'bg-warning')}
                  />

                  {/* Header Segel Resmi & Status */}
                  <CardHeader className="border-b border-border/80 bg-muted/25 py-6">
                    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
                        <OfficialVerificationSeal
                          variant={sealVariant}
                          pulseKey={sealPulseKey}
                          onTriggerPulse={() => setSealPulseKey((k) => k + 1)}
                        />
                        <div className="space-y-1.5">
                          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            Sertifikat Keaslian Digital
                          </p>
                          <CardTitle className="text-xl font-bold tracking-tight text-foreground">
                            {statusInfo.title}
                          </CardTitle>
                          <CardDescription className="text-xs leading-relaxed">
                            {statusInfo.subtitle}
                          </CardDescription>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 sm:justify-start">
                            <span className="inline-flex items-center gap-1.5 rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                              <span>ID: {doc.uuid}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => copyValue('uuid', doc.uuid)}
                              className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                            >
                              {copiedField === 'uuid' ? (
                                <>
                                  <Check className="h-3 w-3 text-success-fg" />
                                  <span className="text-success-fg">Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Salin ID</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-center gap-1.5 sm:items-end">
                        <StatusBadge
                          label={statusInfo.badgeLabel}
                          tone={doc.isAuthentic ? 'success' : 'warning'}
                        />
                        <span className="text-[10.5px] text-muted-foreground">
                          Klik segel untuk verifikasi visual
                        </span>
                      </div>
                    </div>
                  </CardHeader>

                  {/* Grid Metadata Resmi Terstruktur */}
                  <CardContent className="space-y-4 py-6">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {/* Judul Naskah */}
                      <div className="rounded-lg border border-border/80 bg-background/60 p-3.5 transition-colors duration-200 hover:border-primary/40 hover:bg-card sm:col-span-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          <FileText className="h-3.5 w-3.5 text-primary" />
                          <span>Judul Naskah Dinas</span>
                        </div>
                        <div className="mt-1 text-base font-semibold leading-snug text-foreground">
                          {doc.title}
                        </div>
                      </div>

                      {/* Nomor Resmi */}
                      <div className="rounded-lg border border-border/80 bg-background/60 p-3.5 transition-colors duration-200 hover:border-primary/40 hover:bg-card">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            <Hash className="h-3.5 w-3.5 text-primary" />
                            <span>Nomor Resmi</span>
                          </div>
                          {doc.documentNumber ? (
                            <button
                              type="button"
                              onClick={() => copyValue('number', doc.documentNumber ?? '')}
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                              {copiedField === 'number' ? (
                                <>
                                  <Check className="h-3 w-3 text-success-fg" />
                                  <span className="text-success-fg">Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Salin</span>
                                </>
                              )}
                            </button>
                          ) : null}
                        </div>
                        <div className="mt-1 font-mono text-sm font-bold text-foreground">
                          {doc.documentNumber ?? '-'}
                        </div>
                      </div>

                      {/* Kategori & Tanggal Terbit */}
                      <div className="rounded-lg border border-border/80 bg-background/60 p-3.5 transition-colors duration-200 hover:border-primary/40 hover:bg-card">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          <Calendar className="h-3.5 w-3.5 text-primary" />
                          <span>Kategori &amp; Tanggal Terbit</span>
                        </div>
                        <div className="mt-1 text-sm font-medium text-foreground">
                          {doc.categoryName}
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          Diterbitkan: {formatVerifyDateId(doc.issuedDate)}
                        </div>
                      </div>

                      {/* Unit Penerbit */}
                      <div className="rounded-lg border border-border/80 bg-background/60 p-3.5 transition-colors duration-200 hover:border-primary/40 hover:bg-card">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          <Building2 className="h-3.5 w-3.5 text-primary" />
                          <span>Unit Penerbit</span>
                        </div>
                        <div className="mt-1 text-sm font-medium text-foreground">
                          {doc.unitName}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          Kode Unit: {doc.unitCode}
                        </div>
                      </div>

                      {/* Pejabat Pengesah */}
                      <div className="rounded-lg border border-border/80 bg-background/60 p-3.5 transition-colors duration-200 hover:border-primary/40 hover:bg-card">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          <UserCheck className="h-3.5 w-3.5 text-primary" />
                          <span>Pejabat Pengesah</span>
                        </div>
                        {doc.signerName ? (
                          <>
                            <div className="mt-1 text-sm font-semibold text-foreground">
                              {doc.signerName}
                            </div>
                            {doc.signerPosition ? (
                              <div className="mt-0.5 text-xs text-muted-foreground">
                                {doc.signerPosition}
                              </div>
                            ) : null}
                          </>
                        ) : (
                          <div className="mt-1 text-sm text-muted-foreground">
                            {getVisibilityLabel(doc.visibility)}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Panel Sidik Integritas Kriptografis SHA-256 */}
                    {doc.sha256 ? (
                      <div className="rounded-lg border border-border bg-muted/35 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            <Fingerprint className="h-3.5 w-3.5 text-primary" />
                            <span>SHA-256 Integritas Berkas</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyValue('sha256', doc.sha256 ?? '')}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            {copiedField === 'sha256' ? (
                              <>
                                <Check className="h-3 w-3 text-success-fg" />
                                <span className="text-success-fg">Hash Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Salin SHA-256</span>
                              </>
                            )}
                          </button>
                        </div>
                        <code className="mt-2 block break-all rounded-md border border-border/70 bg-background px-3 py-2 font-mono text-[11.5px] leading-relaxed text-foreground">
                          {doc.sha256}
                        </code>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                {/* Pratinjau Naskah Publik atau Pemberitahuan Akses Terbatas */}
                {doc.canPreviewOrDownload ? (
                  <Card className="overflow-hidden border-border shadow-sm">
                    <CardHeader className="flex flex-col gap-3 border-b border-border/70 bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-sm font-semibold">
                          Pratinjau Naskah Publik
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Dokumen bervisibilitas publik tersedia untuk dibaca dan diunduh secara
                          resmi.
                        </CardDescription>
                      </div>
                      <a href={getPublicVerifyDownloadUrl(uuid)} className="shrink-0">
                        <Button
                          size="sm"
                          className="gap-1.5 transition-transform duration-200 hover:-translate-y-0.5"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Unduh Berkas</span>
                        </Button>
                      </a>
                    </CardHeader>
                    <CardContent className="pt-4">
                      <FilePreviewPanel
                        streamUrl={getPublicVerifyStreamUrl(uuid)}
                        downloadUrl={getPublicVerifyDownloadUrl(uuid)}
                        title={doc.title}
                        heightClassName="h-[600px]"
                      />
                    </CardContent>
                  </Card>
                ) : (
                  <Card className="border-border bg-muted/20">
                    <CardContent className="flex items-start gap-3 py-5 text-xs leading-relaxed text-muted-foreground sm:items-center sm:text-sm">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                        <Lock className="h-4 w-4" />
                      </span>
                      <span>
                        Keaslian metadata naskah telah terkonfirmasi secara resmi, namun isi berkas
                        bersifat{' '}
                        <strong className="text-foreground">
                          {getVisibilityLabel(doc.visibility)}
                        </strong>{' '}
                        sehingga hanya dapat diakses oleh pegawai berwenang melalui Panel Admin.
                      </span>
                    </CardContent>
                  </Card>
                )}
              </>
            );
          })()
        )}
      </main>
    </PublicShell>
  );
}
