import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { PostPeriod } from '@dms/shared';
import {
  ArrowRight,
  Calendar,
  Camera,
  Eye,
  Newspaper,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { PublicShell } from '@/components/shared/public-shell';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { resolveApiMediaUrl, usePublicLandingQuery, usePublicPostsQuery } from '../api';

function formatNewsDateId(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

export function PublicNewsListPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [period, setPeriod] = useState<PostPeriod | ''>('');

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const landingQuery = usePublicLandingQuery();
  const query = usePublicPostsQuery({
    page,
    q: debouncedSearch || undefined,
    categorySlug: categorySlug || undefined,
    period: period || undefined,
  });

  const data = query.data;
  const settings = landingQuery.data?.settings;
  const bannerUrl = resolveApiMediaUrl(settings?.heroBannerUrl);
  const universityName = settings?.universityName?.trim() || 'Universitas Bina Insan';
  const hasActiveFilters = Boolean(search.trim() || categorySlug || period);

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCategorySlug('');
    setPeriod('');
    setPage(1);
  };

  // Tampilkan berita pertama sebagai Headline Sorotan saat di halaman 1 tanpa filter aktif
  const showSpotlight = Boolean(!hasActiveFilters && page === 1 && data && data.items.length > 0);
  const spotlightPost = showSpotlight ? data?.items[0] : undefined;
  const gridPosts = showSpotlight ? (data?.items.slice(1) ?? []) : (data?.items ?? []);

  return (
    <PublicShell>
      {/* ==================== EDITORIAL HERO BANNER ==================== */}
      <section className="relative overflow-hidden border-b border-border bg-card">
        {bannerUrl ? (
          <>
            <img
              src={bannerUrl}
              alt={`Banner Warta ${universityName}`}
              decoding="async"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-100 sm:object-right"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface-inverse/75 via-surface-inverse/40 via-55% to-surface-inverse/10"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-surface-inverse/40 via-transparent to-transparent"
            />
          </>
        ) : null}

        <div className="relative mx-auto max-w-6xl px-4 pt-10 pb-16 sm:pt-14 sm:pb-20">
          <div className="max-w-2xl space-y-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md backdrop-saturate-150 ${
                bannerUrl
                  ? 'border-white/35 bg-surface-inverse/35 text-white'
                  : 'border-white/60 bg-card/35 text-primary shadow-primary/10 ring-1 ring-primary/15 dark:border-white/15 dark:bg-card/30'
              }`}
            >
              <Newspaper className="h-3.5 w-3.5" />
              <span>{settings?.newsSectionBadge ?? 'Portal Warta & Dokumentasi Resmi'}</span>
            </span>
            <h1
              className={`text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl ${
                bannerUrl
                  ? 'text-white drop-shadow-[0_2px_6px_rgb(2_6_23/0.45)]'
                  : 'text-foreground'
              }`}
            >
              Warta &amp; Dokumentasi Kampus
            </h1>
            <p
              className={`text-sm leading-relaxed ${
                bannerUrl
                  ? 'text-white/95 drop-shadow-[0_1px_4px_rgb(2_6_23/0.5)]'
                  : 'text-muted-foreground'
              }`}
            >
              Berita resmi, liputan kegiatan akademik, pengumuman penting, serta galeri dokumentasi
              visual {universityName}.
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-10">
        {/* ==================== FLOATING FILTER BAR ==================== */}
        <div className="relative z-10 -mt-8 rounded-xl border border-border bg-card/95 p-3.5 shadow-md backdrop-blur-md sm:-mt-9">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="public-news-search"
                name="q"
                aria-label="Cari warta kampus"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari berita, seminar, wisuda, pengumuman..."
                className="pl-9 pr-8"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Hapus kata kunci pencarian"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                  className="absolute right-2.5 top-2.5 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <Select
              id="public-news-category"
              name="categorySlug"
              aria-label="Filter kategori berita"
              className="w-full sm:w-48"
              value={categorySlug}
              onChange={(e) => {
                setCategorySlug(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua Kategori</option>
              {(data?.categories ?? []).map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>

            <Select
              id="public-news-period"
              name="period"
              aria-label="Filter periode berita"
              className="w-full sm:w-44"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value as PostPeriod | '');
                setPage(1);
              }}
            >
              <option value="">Semua Periode</option>
              <option value="daily">Harian</option>
              <option value="weekly">Mingguan</option>
              <option value="monthly">Bulanan</option>
            </Select>

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
                className="h-9 gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </Button>
            ) : null}
          </div>
        </div>

        {/* ==================== CONTENT AREA ==================== */}
        {query.isPending ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Card key={i} className="overflow-hidden">
                <div className="h-44 w-full animate-pulse bg-muted/60" />
                <CardHeader className="space-y-2.5">
                  <div className="flex gap-2">
                    <div className="h-5 w-20 animate-pulse rounded bg-muted/60" />
                    <div className="h-5 w-14 animate-pulse rounded bg-muted/60" />
                  </div>
                  <div className="h-5 w-full animate-pulse rounded bg-muted/60" />
                  <div className="h-4 w-3/4 animate-pulse rounded bg-muted/50" />
                </CardHeader>
              </Card>
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Newspaper className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Belum ada warta yang sesuai filter
                </p>
                <p className="text-xs text-muted-foreground">
                  Coba ubah kata kunci pencarian atau pilih kategori/periode lain.
                </p>
              </div>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="mt-1 gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Tampilkan Semua Warta</span>
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {/* Berita Sorotan Utama (Halaman 1 tanpa filter) */}
            {spotlightPost ? (
              <Card className="group overflow-hidden border-border/90 transition-all duration-300 ease-out hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none">
                <div className="grid lg:grid-cols-12">
                  <Link
                    to="/berita/$slug"
                    params={{ slug: spotlightPost.slug }}
                    tabIndex={-1}
                    className="relative block h-60 overflow-hidden bg-muted/40 sm:h-72 lg:col-span-6 lg:h-[340px]"
                  >
                    {resolveApiMediaUrl(spotlightPost.thumbnailUrl) ? (
                      <img
                        src={resolveApiMediaUrl(spotlightPost.thumbnailUrl) ?? ''}
                        alt={spotlightPost.title}
                        className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                        <Newspaper className="h-10 w-10 opacity-50" />
                      </div>
                    )}
                    <span className="absolute left-3.5 top-3.5 inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow-sm">
                      <Sparkles className="h-3 w-3" />
                      <span>Warta Utama</span>
                    </span>
                    {spotlightPost.photosCount > 0 ? (
                      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-lg bg-surface-inverse/80 px-2.5 py-1 text-[11px] font-medium text-surface-inverse-foreground backdrop-blur-sm">
                        <Camera className="h-3 w-3" />
                        <span>{spotlightPost.photosCount} foto</span>
                      </span>
                    ) : null}
                  </Link>

                  <div className="flex flex-col justify-between p-5 sm:p-7 lg:col-span-6">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={spotlightPost.categoryName} tone="info" />
                        <StatusBadge label={spotlightPost.unitCode} tone="neutral" />
                      </div>
                      <h2 className="text-xl font-bold leading-snug tracking-tight text-foreground sm:text-2xl">
                        <Link
                          to="/berita/$slug"
                          params={{ slug: spotlightPost.slug }}
                          className="transition-colors duration-200 group-hover:text-primary hover:underline"
                        >
                          {spotlightPost.title}
                        </Link>
                      </h2>
                      {spotlightPost.excerpt ? (
                        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                          {spotlightPost.excerpt}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-primary/70" />
                          <span>
                            {formatNewsDateId(spotlightPost.eventDate ?? spotlightPost.publishedAt)}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Eye className="h-3.5 w-3.5" />
                          <span>{spotlightPost.viewsCount} dilihat</span>
                        </span>
                      </div>

                      <Link
                        to="/berita/$slug"
                        params={{ slug: spotlightPost.slug }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition-colors hover:underline"
                      >
                        <span>Baca Selengkapnya</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" />
                      </Link>
                    </div>
                  </div>
                </div>
              </Card>
            ) : null}

            {/* Grid Kartu Warta */}
            {gridPosts.length > 0 ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {gridPosts.map((post) => {
                  const thumb = resolveApiMediaUrl(post.thumbnailUrl);
                  return (
                    <Card
                      key={post.id}
                      className="group flex flex-col overflow-hidden transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-primary/40 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none"
                    >
                      <Link
                        to="/berita/$slug"
                        params={{ slug: post.slug }}
                        tabIndex={-1}
                        className="relative block overflow-hidden bg-muted/40"
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={post.title}
                            className="h-44 w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-44 w-full items-center justify-center text-muted-foreground transition-colors duration-300 group-hover:bg-primary/5 group-hover:text-primary">
                            <Newspaper className="h-7 w-7 opacity-60 transition-transform duration-300 group-hover:scale-110" />
                          </div>
                        )}
                        {post.photosCount > 0 ? (
                          <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-surface-inverse/80 px-2 py-0.5 text-[10.5px] font-medium text-surface-inverse-foreground backdrop-blur-sm">
                            <Camera className="h-3 w-3" />
                            <span>{post.photosCount}</span>
                          </span>
                        ) : null}
                      </Link>

                      <CardHeader className="flex-1 space-y-2 pb-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge label={post.categoryName} tone="info" />
                          <StatusBadge label={post.unitCode} tone="neutral" />
                        </div>
                        <CardTitle className="line-clamp-2 text-base leading-snug">
                          <Link
                            to="/berita/$slug"
                            params={{ slug: post.slug }}
                            className="transition-colors duration-200 group-hover:text-primary hover:underline"
                          >
                            {post.title}
                          </Link>
                        </CardTitle>
                        <CardDescription className="line-clamp-2 text-xs leading-relaxed">
                          {post.excerpt ?? ''}
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="mt-auto flex items-center justify-between border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-primary/70" />
                          <span>{formatNewsDateId(post.eventDate ?? post.publishedAt)}</span>
                        </span>
                        <span className="inline-flex items-center gap-2.5">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Eye className="h-3 w-3" />
                            {post.viewsCount}
                          </span>
                          <Link
                            to="/berita/$slug"
                            params={{ slug: post.slug }}
                            className="inline-flex items-center gap-0.5 font-semibold text-primary hover:underline"
                          >
                            <span>Baca</span>
                            <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                          </Link>
                        </span>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : null}
          </div>
        )}

        {/* ==================== PAGINATION ==================== */}
        {data && data.meta.totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
            <span>
              Halaman <strong className="text-foreground">{data.meta.page}</strong> dari{' '}
              <strong className="text-foreground">{data.meta.totalPages}</strong> ({data.meta.total}{' '}
              berita)
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        ) : null}
      </main>
    </PublicShell>
  );
}
