import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowRight,
  Award,
  ExternalLink,
  FileCheck2,
  FileText,
  Newspaper,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { PublicShell } from '@/components/shared/public-shell';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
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
    limit: settings?.docsPerPage ?? 10,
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
            <img
              src={bannerUrl}
              alt="Banner Beranda"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15"
            />
          ) : null}
          <div className="relative mx-auto max-w-6xl px-4 py-14 sm:py-20">
            <div className="max-w-3xl space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <ShieldCheck className="h-3.5 w-3.5" />
                {settings?.heroBadge ?? 'Pusat Publikasi & Arsip Resmi Kampus'}
              </span>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
                {settings?.heroTitle ?? 'Satu Gerbang Naskah Resmi, Dokumentasi & Akreditasi'}
              </h1>
              <p className="text-base text-muted-foreground">
                {settings?.heroSubtitle ??
                  settings?.systemTagline ??
                  'Pangkalan data naskah dinas sah berverifikasi QR, layanan izin penelitian mahasiswa, bank data borang akreditasi, dan warta resmi Universitas Bina Insan.'}
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <a href={settings?.heroCtaPrimaryUrl ?? '#dokumen-publik'}>
                  <Button>
                    <span>{settings?.heroCtaPrimaryLabel ?? 'Jelajahi Dokumen Publik'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </a>
                <a href={settings?.heroCtaSecondaryUrl ?? '/berita'}>
                  <Button variant="outline">
                    <Newspaper className="h-4 w-4" />
                    <span>{settings?.heroCtaSecondaryLabel ?? 'Warta & Kegiatan Kampus'}</span>
                  </Button>
                </a>
                <Link to="/izin-penelitian">
                  <Button variant="ghost">
                    <FileCheck2 className="h-4 w-4" />
                    <span>Ajukan Izin Penelitian</span>
                  </Button>
                </Link>
                <Link to="/izin-penelitian/status">
                  <Button variant="ghost">
                    <Search className="h-4 w-4" />
                    <span>Lacak Izin Penelitian</span>
                  </Button>
                </Link>
              </div>
            </div>

            {/* Live Counters */}
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-background/80 p-4">
                <div className="text-2xl font-bold text-primary">
                  {landingQuery.data?.stats.publicDocuments ?? 0}
                </div>
                <div className="text-xs text-muted-foreground">Dokumen Publik Terverifikasi QR</div>
              </div>
              <div className="rounded-lg border border-border bg-background/80 p-4">
                <div className="text-2xl font-bold text-primary">
                  {landingQuery.data?.stats.accreditedUnits ?? 0}
                </div>
                <div className="text-xs text-muted-foreground">Unit & Program Studi Terdaftar</div>
              </div>
              <div className="rounded-lg border border-border bg-background/80 p-4">
                <div className="text-2xl font-bold text-primary">
                  {landingQuery.data?.stats.publishedPosts ?? 0}
                </div>
                <div className="text-xs text-muted-foreground">Warta & Dokumentasi Kegiatan</div>
              </div>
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

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {landingQuery.data.accreditationShowcase.map((u) => (
                <Card key={u.id} className="flex flex-col justify-between">
                  <CardHeader className="space-y-2 pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="flex min-w-0 items-start gap-1.5 text-sm leading-snug">
                        <Award className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span className="min-w-0 break-words">
                          {u.name}
                          {u.degreeLevel ? ` (${u.degreeLevel})` : ''}
                        </span>
                      </CardTitle>
                      {u.accreditationGrade ? (
                        <StatusBadge label={u.accreditationGrade} tone="success" />
                      ) : null}
                    </div>
                    <CardDescription className="space-y-1 text-xs">
                      <div>
                        <span className="font-mono font-semibold text-foreground/80">
                          [{u.code}]
                        </span>{' '}
                        {u.accreditationBody ?? u.accreditationInstrument ?? 'BAN-PT / LAM'}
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
                        <div className="text-[11px] font-medium text-success-fg">
                          Berlaku s.d. {formatAccreditationDateId(u.accreditationExpiredDate)}
                        </div>
                      ) : null}
                    </CardDescription>
                  </CardHeader>
                  {u.assessorPortalOpen ? (
                    <CardContent className="border-t border-border/60 pt-3">
                      <Link
                        to="/bukti-borang/unit/$unitCode"
                        params={{ unitCode: u.code }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <span>Buka Portal Asesor Akreditasi</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </CardContent>
                  ) : null}
                </Card>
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
              limit={publicDocMeta?.limit ?? settings?.docsPerPage ?? 10}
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
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <span>{settings?.newsViewAllLabel ?? 'Lihat Semua Warta Kampus'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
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
                  <Card key={post.id} className="flex flex-col overflow-hidden">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={post.title}
                        className="h-40 w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-40 w-full items-center justify-center bg-muted/40 text-muted-foreground">
                        <Newspaper className="h-6 w-6" />
                      </div>
                    )}
                    <CardHeader className="pb-2">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge label={post.categoryName} tone="info" />
                        <StatusBadge label={post.unitCode} tone="neutral" />
                      </div>
                      <CardTitle className="line-clamp-2 pt-1 text-base">
                        <Link
                          to="/berita/$slug"
                          params={{ slug: post.slug }}
                          className="hover:text-primary hover:underline"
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
