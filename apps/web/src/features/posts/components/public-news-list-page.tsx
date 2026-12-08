import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { PostPeriod } from '@dms/shared';
import { Calendar, Camera, Eye, Search } from 'lucide-react';
import { PublicShell } from '@/components/shared/public-shell';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { resolveApiMediaUrl, usePublicPostsQuery } from '../api';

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

  const query = usePublicPostsQuery({
    page,
    q: debouncedSearch || undefined,
    categorySlug: categorySlug || undefined,
    period: period || undefined,
  });

  const data = query.data;

  return (
    <PublicShell>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Warta &amp; Dokumentasi Kampus
          </h1>
          <p className="text-xs text-muted-foreground">
            Berita resmi, liputan kegiatan akademik, dan galeri dokumentasi visual kampus.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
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
              className="pl-8"
            />
          </div>
          <Select
            id="public-news-category"
            name="categorySlug"
            aria-label="Filter kategori berita"
            className="w-48"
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
            className="w-40"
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
        </div>

        {query.isPending ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            Memuat warta kampus...
          </div>
        ) : !data || data.items.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              Belum ada berita terbit yang sesuai filter.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((post) => {
              const thumb = resolveApiMediaUrl(post.thumbnailUrl);
              return (
                <Card key={post.id} className="flex flex-col overflow-hidden">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={post.title}
                      className="h-44 w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-44 w-full items-center justify-center bg-muted/40 text-xs text-muted-foreground">
                      Dokumentasi UNIVBI
                    </div>
                  )}
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center gap-1.5">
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
                  <CardContent className="mt-auto flex items-center justify-between pt-0 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {post.eventDate ?? post.publishedAt?.slice(0, 10) ?? '-'}
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-flex items-center gap-0.5">
                        <Camera className="h-3 w-3" />
                        {post.photosCount}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <Eye className="h-3 w-3" />
                        {post.viewsCount}
                      </span>
                    </span>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {data && data.meta.totalPages > 1 ? (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Halaman {data.meta.page} dari {data.meta.totalPages} ({data.meta.total} berita)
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
