import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowRight,
  Award,
  Building2,
  ExternalLink,
  FileText,
  Newspaper,
  ShieldCheck,
} from 'lucide-react';
import { PublicShell } from '@/components/shared/public-shell';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { ShineStatCard } from '@/components/shared/shine-stat-card';
import { StatusBadge } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { resolveApiMediaUrl, usePublicDocumentsSearchQuery, usePublicLandingQuery } from '../api';

function formatAccreditationDateId(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

const PUBLIC_DOCS_PER_PAGE = 5;

export function PublicLandingPage() {
  const landingQuery = usePublicLandingQuery();
  const [docPage, setDocPage] = useState(1);
  const [docSearch, setDocSearch] = useState('');
  const [debouncedDocSearch, setDebouncedDocSearch] = useState('');
  const [docUnitId, setDocUnitId] = useState('');
  const [docCatId, setDocCatId] = useState('');
  const [docYearId, setDocYearId] = useState('');

  useEffect(() => {
    const trimmed = docSearch.trim();
    if (!trimmed) {
      setDebouncedDocSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedDocSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [docSearch]);

  const settings = landingQuery.data?.settings;
  const docsQuery = usePublicDocumentsSearchQuery({
    page: docPage,
    limit: PUBLIC_DOCS_PER_PAGE,
    q: debouncedDocSearch || undefined,
    unitId: docUnitId ? Number(docUnitId) : undefined,
    categoryId: docCatId ? Number(docCatId) : undefined,
    academicYearId: docYearId ? Number(docYearId) : undefined,
  });

  type PublicDocRow = NonNullable<typeof docsQuery.data>['data'][number];
  const publicDocRows = docsQuery.data?.data ?? [];
  const publicDocMeta = docsQuery.data?.meta;

  const publicDocColumns = useMemo<ColumnDef<DmsTableFeatures, PublicDocRow, unknown>[]>(
    () => [
      {
        accessorKey: 'documentNumber',
        header: 'Nomor & Tanggal',
        cell: ({ row }) => (
          <div>
            <div className="font-mono text-xs font-semibold text-foreground">
              {row.original.documentNumber ?? '-'}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {row.original.issuedDate ?? '-'}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'title',
        header: 'Judul Dokumen',
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-foreground">{row.original.title}</span>
        ),
      },
      {
        accessorKey: 'unitCode',
        header: 'Unit & Kategori',
        cell: ({ row }) => (
          <div>
            <div className="text-xs font-semibold text-foreground">{row.original.unitCode}</div>
            <div className="text-[11px] text-muted-foreground">{row.original.categoryName}</div>
          </div>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Verifikasi QR</span>,
        cell: ({ row }) => (
          <TableRowActions
            className="w-full"
            actions={[
              {
                key: 'verify',
                label: 'Verifikasi & Unduh',
                icon: FileText,
                tone: 'primary',
                showLabel: true,
                to: '/verify/$uuid',
                params: { uuid: row.original.uuid },
              },
            ]}
          />
        ),
      },
    ],
    [],
  );

  const faviconUrl = resolveApiMediaUrl(settings?.faviconUrl);
  const bannerUrl = resolveApiMediaUrl(settings?.heroBannerUrl);

  useEffect(() => {
    if (settings?.systemName && settings?.universityName) {
      document.title = `${settings.systemName} — ${settings.universityName}`;
    }
    if (faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = faviconUrl;
    }
  }, [settings?.systemName, settings?.universityName, faviconUrl]);

  return (
    <PublicShell>
      <main className="flex-1">
        {/* Hero Section CMS */}
        <section className="relative overflow-hidden border-b border-border bg-card">
          {bannerUrl ? (
            <>
              <img
                src={bannerUrl}
                alt="Banner Beranda"
                fetchPriority="high"
                decoding="async"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-100 sm:object-right"
              />
              {/* Scrim gelap lembut kiri-ke-kanan agar teks putih tajam & banner tetap cerah */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface-inverse/75 via-surface-inverse/40 via-55% to-surface-inverse/10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-surface-inverse/45 via-transparent to-transparent"
              />
            </>
          ) : null}
          <div className="relative mx-auto max-w-6xl px-4 py-14 sm:py-20">
            <div className="max-w-2xl space-y-4">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md backdrop-saturate-150 transition-all duration-300 ease-out motion-reduce:transition-none ${
                  bannerUrl
                    ? 'border-white/35 bg-surface-inverse/35 text-white hover:bg-surface-inverse/50'
                    : 'border-white/60 bg-card/35 text-primary shadow-primary/10 ring-1 ring-primary/15 hover:bg-card/50 hover:ring-primary/30 dark:border-white/15 dark:bg-card/30 dark:hover:bg-card/45'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {settings?.heroBadge ?? 'Pusat Publikasi & Arsip Resmi Kampus'}
              </span>
              <h1
                className={`text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl ${
                  bannerUrl
                    ? 'text-white drop-shadow-[0_2px_6px_rgb(2_6_23/0.45)]'
                    : 'text-foreground'
                }`}
              >
                {settings?.heroTitle ?? 'Satu Gerbang Naskah Resmi, Dokumentasi & Akreditasi'}
              </h1>
              <p
                className={`text-base ${
                  bannerUrl
                    ? 'text-white/95 drop-shadow-[0_1px_4px_rgb(2_6_23/0.5)]'
                    : 'text-muted-foreground'
                }`}
              >
                {settings?.heroSubtitle ??
                  settings?.systemTagline ??
                  'Pangkalan data naskah dinas sah berverifikasi QR, bank data borang akreditasi, dan warta resmi Universitas Bina Insan.'}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <a
                  href={settings?.heroCtaPrimaryUrl ?? '#dokumen-publik'}
                  className="group inline-flex transition-transform duration-300 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none"
                >
                  <Button
                    size="lg"
                    className="rounded-xl px-6 font-semibold shadow-sm transition-all duration-300 ease-out hover:shadow-lg hover:shadow-primary/25 motion-reduce:transition-none"
                  >
                    <span>{settings?.heroCtaPrimaryLabel ?? 'Jelajahi Dokumen Publik'}</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 ease-out group-hover:translate-x-1 motion-reduce:transition-none" />
                  </Button>
                </a>

                <Link
                  to="/berita"
                  className="group inline-flex transition-transform duration-300 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none"
                >
                  <Button
                    size="lg"
                    variant="outline"
                    className="rounded-xl border-border/80 bg-card/85 px-5 font-semibold backdrop-blur-md transition-all duration-300 ease-out hover:border-primary/50 hover:bg-card hover:text-primary hover:shadow-md motion-reduce:transition-none"
                  >
                    <Newspaper className="h-4 w-4 transition-transform duration-300 ease-out group-hover:-rotate-6 motion-reduce:transition-none" />
                    <span>Warta &amp; Acara</span>
                  </Button>
                </Link>
              </div>
            </div>

            {/* Live Counters — @shadcnuikit/shineborder13 */}
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              <ShineStatCard
                primaryColor="var(--color-violet-500)"
                secondaryColor="var(--color-sky-400)"
                duration={4}
                borderWidth={1.5}
                className="group cursor-default bg-card/85 p-5 backdrop-blur-md transition-all duration-300 ease-out hover:-translate-y-1 hover:bg-card/95 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-3xl font-bold tabular-nums tracking-tight text-primary transition-transform duration-300 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none">
                      {landingQuery.data?.stats.publicDocuments ?? 0}
                    </div>
                    <div className="text-xs font-medium text-muted-foreground">
                      Dokumen Publik Terverifikasi QR
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-all duration-300 ease-out group-hover:scale-110 group-hover:bg-primary/15 motion-reduce:transition-none">
                    <FileText className="h-5 w-5" />
                  </div>
                </div>
              </ShineStatCard>

              <ShineStatCard
                primaryColor="var(--color-sky-400)"
                secondaryColor="var(--color-emerald-400)"
                duration={4.5}
                borderWidth={1.5}
                className="group cursor-default bg-card/85 p-5 backdrop-blur-md transition-all duration-300 ease-out hover:-translate-y-1 hover:bg-card/95 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-3xl font-bold tabular-nums tracking-tight text-primary transition-transform duration-300 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none">
                      {landingQuery.data?.stats.accreditedUnits ?? 0}
                    </div>
                    <div className="text-xs font-medium text-muted-foreground">
                      Unit &amp; Program Studi Terdaftar
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-all duration-300 ease-out group-hover:scale-110 group-hover:bg-primary/15 motion-reduce:transition-none">
                    <Building2 className="h-5 w-5" />
                  </div>
                </div>
              </ShineStatCard>

              <ShineStatCard
                primaryColor="var(--color-violet-500)"
                secondaryColor="var(--color-sky-400)"
                duration={5}
                borderWidth={1.5}
                className="group cursor-default bg-card/85 p-5 backdrop-blur-md transition-all duration-300 ease-out hover:-translate-y-1 hover:bg-card/95 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-3xl font-bold tabular-nums tracking-tight text-primary transition-transform duration-300 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none">
                      {landingQuery.data?.stats.publishedPosts ?? 0}
                    </div>
                    <div className="text-xs font-medium text-muted-foreground">
                      Warta &amp; Dokumentasi Kegiatan
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-all duration-300 ease-out group-hover:scale-110 group-hover:bg-primary/15 motion-reduce:transition-none">
                    <Newspaper className="h-5 w-5" />
                  </div>
                </div>
              </ShineStatCard>
            </div>
          </div>
        </section>

        {/* Etalase Akreditasi Unit & Program Studi */}
        {landingQuery.data && landingQuery.data.accreditationShowcase.length > 0 ? (
          <section className="mx-auto max-w-6xl space-y-4 px-4 py-12">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Penjaminan Mutu & Akreditasi
              </p>
              <h2 className="text-2xl font-bold tracking-tight">
                Etalase Akreditasi Institusi & Program Studi
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {landingQuery.data.accreditationShowcase.map((u) => (
                <ShineStatCard
                  key={u.id}
                  primaryColor="var(--color-violet-500)"
                  secondaryColor="var(--color-sky-400)"
                  duration={4.5}
                  borderWidth={1.5}
                  className="group flex flex-col justify-between bg-card/95 transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none"
                >
                  <CardHeader className="space-y-3 pb-4">
                    <div className="flex items-start justify-between gap-2.5">
                      <CardTitle className="flex min-w-0 items-start gap-2.5 text-sm leading-snug">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-all duration-300 ease-out group-hover:scale-110 group-hover:bg-primary/15 motion-reduce:transition-none">
                          <Award className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 pt-1 break-words transition-colors duration-200 group-hover:text-primary">
                          {u.name}
                          {u.degreeLevel ? ` (${u.degreeLevel})` : ''}
                        </span>
                      </CardTitle>
                      {u.accreditationGrade ? (
                        <div className="shrink-0 transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none">
                          <StatusBadge label={u.accreditationGrade} tone="success" />
                        </div>
                      ) : null}
                    </div>
                    <CardDescription className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground/85 transition-colors duration-200 group-hover:bg-primary/10 group-hover:text-primary">
                          {u.code}
                        </span>
                        <span>
                          {u.accreditationBody ?? u.accreditationInstrument ?? 'BAN-PT / LAM'}
                        </span>
                      </div>
                      {u.accreditationSkNumber ? (
                        <div
                          className="truncate font-mono text-[11px]"
                          title={u.accreditationSkNumber}
                        >
                          SK: {u.accreditationSkNumber}
                        </div>
                      ) : null}
                      {u.accreditationExpiredDate ? (
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-success-fg">
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-success"
                            aria-hidden="true"
                          />
                          <span>
                            Berlaku s.d. {formatAccreditationDateId(u.accreditationExpiredDate)}
                          </span>
                        </div>
                      ) : null}
                    </CardDescription>
                  </CardHeader>
                  {u.assessorPortalOpen ? (
                    <CardContent className="border-t border-border/60 pt-3">
                      <Link
                        to="/bukti-borang/unit/$unitCode"
                        params={{ unitCode: u.code }}
                        className="group/link inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:underline"
                      >
                        <span>Buka Portal Asesor Akreditasi</span>
                        <ExternalLink className="h-3 w-3 transition-transform duration-200 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5" />
                      </Link>
                    </CardContent>
                  ) : null}
                </ShineStatCard>
              ))}
            </div>
          </section>
        ) : null}

        {/* Tabel Pencarian Dokumen Publik */}
        <section id="dokumen-publik" className="border-y border-border bg-muted/20 py-12">
          <div className="mx-auto max-w-6xl space-y-5 px-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                {settings?.docsSectionBadge ?? 'Transparansi Informasi Publik'}
              </p>
              <h2 className="text-2xl font-bold tracking-tight">
                {settings?.docsSectionTitle ?? 'Daftar Naskah Dinas & Dokumen Publik'}
              </h2>
              {settings?.docsSectionDescription ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {settings.docsSectionDescription}
                </p>
              ) : null}
            </div>

            <TableFilterBar
              searchValue={docSearch}
              onSearchChange={(val) => {
                setDocSearch(val);
                setDocPage(1);
              }}
              searchPlaceholder="Cari judul dokumen atau nomor resmi..."
              activeFilterCount={
                (docSearch.trim() ? 1 : 0) +
                (docUnitId ? 1 : 0) +
                (docCatId ? 1 : 0) +
                (docYearId ? 1 : 0)
              }
              onReset={() => {
                setDocSearch('');
                setDocUnitId('');
                setDocCatId('');
                setDocYearId('');
                setDocPage(1);
              }}
              resultSummary={publicDocMeta ? `${publicDocMeta.total} dokumen` : undefined}
              filterModalTitle="Filter Dokumen Publik"
              filterModalDescription="Saring dokumen resmi publik berdasarkan unit penerbit, kategori, dan tahun akademik."
              filterModalCount={(docUnitId ? 1 : 0) + (docCatId ? 1 : 0) + (docYearId ? 1 : 0)}
              onResetModalFilters={() => {
                setDocUnitId('');
                setDocCatId('');
                setDocYearId('');
                setDocPage(1);
              }}
              filterModalContent={
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="pub-doc-unit">Unit Penerbit</Label>
                    <Select
                      id="pub-doc-unit"
                      value={docUnitId}
                      onChange={(e) => {
                        setDocUnitId(e.target.value);
                        setDocPage(1);
                      }}
                    >
                      <option value="">Semua Unit</option>
                      {(landingQuery.data?.documentFilters.units ?? []).map((u) => (
                        <option key={u.id} value={u.id}>
                          [{u.code}] {u.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pub-doc-cat">Kategori Dokumen</Label>
                    <Select
                      id="pub-doc-cat"
                      value={docCatId}
                      onChange={(e) => {
                        setDocCatId(e.target.value);
                        setDocPage(1);
                      }}
                    >
                      <option value="">Semua Kategori</option>
                      {(landingQuery.data?.documentFilters.categories ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pub-doc-year">Tahun Akademik</Label>
                    <Select
                      id="pub-doc-year"
                      value={docYearId}
                      onChange={(e) => {
                        setDocYearId(e.target.value);
                        setDocPage(1);
                      }}
                    >
                      <option value="">Semua Tahun</option>
                      {(landingQuery.data?.documentFilters.academicYears ?? []).map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              }
            />

            <ServerDataTable
              caption="Daftar Dokumen Publik Resmi UNIVBI"
              columns={publicDocColumns}
              data={publicDocRows}
              page={publicDocMeta?.page ?? docPage}
              limit={publicDocMeta?.limit ?? PUBLIC_DOCS_PER_PAGE}
              total={publicDocMeta?.total ?? publicDocRows.length}
              isLoading={docsQuery.isPending}
              emptyMessage="Belum ada dokumen publik yang sesuai kriteria pencarian."
              onPageChange={setDocPage}
            />
          </div>
        </section>

        {/* Warta & Publikasi Kampus Terbaru */}
        <section className="mx-auto max-w-6xl space-y-5 px-4 py-12">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                {settings?.newsSectionBadge ?? 'Kabar & Kegiatan'}
              </p>
              <h2 className="text-2xl font-bold tracking-tight">
                {settings?.newsSectionTitle ?? 'Warta & Publikasi Kampus Terbaru'}
              </h2>
              {settings?.newsSectionDescription ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {settings.newsSectionDescription}
                </p>
              ) : null}
            </div>
            <Link
              to="/berita"
              className="group inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:underline"
            >
              <span>{settings?.newsViewAllLabel ?? 'Lihat Semua Warta Kampus'}</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 ease-out group-hover:translate-x-1 motion-reduce:transition-none" />
            </Link>
          </div>

          {!landingQuery.data || landingQuery.data.latestPosts.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                Belum ada warta kampus yang diterbitkan.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {landingQuery.data.latestPosts.map((post) => {
                const thumb = resolveApiMediaUrl(post.thumbnailUrl);
                return (
                  <Card
                    key={post.id}
                    className="group flex flex-col overflow-hidden transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-primary/40 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none"
                  >
                    <Link
                      to="/berita/$slug"
                      params={{ slug: post.slug }}
                      className="block overflow-hidden"
                      tabIndex={-1}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={post.title}
                          className="h-44 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-44 w-full items-center justify-center bg-muted/40 text-muted-foreground transition-colors duration-300 group-hover:bg-primary/5 group-hover:text-primary">
                          <Newspaper className="h-6 w-6 transition-transform duration-300 group-hover:scale-110" />
                        </div>
                      )}
                    </Link>
                    <CardHeader className="pb-4">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge label={post.categoryName} tone="info" />
                        <StatusBadge label={post.unitCode} tone="neutral" />
                      </div>
                      <CardTitle className="line-clamp-2 pt-1 text-base">
                        <Link
                          to="/berita/$slug"
                          params={{ slug: post.slug }}
                          className="transition-colors duration-200 group-hover:text-primary hover:underline"
                        >
                          {post.title}
                        </Link>
                      </CardTitle>
                      <CardDescription className="line-clamp-2 text-xs">
                        {post.excerpt ?? ''}
                      </CardDescription>
                    </CardHeader>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </PublicShell>
  );
}
