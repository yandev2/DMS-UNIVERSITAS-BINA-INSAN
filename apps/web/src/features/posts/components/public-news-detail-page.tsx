import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { PostPeriod } from '@dms/shared';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Home,
  Image as ImageIcon,
  Link2,
  MapPin,
  Maximize2,
  Share2,
  Star,
} from 'lucide-react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PublicShell } from '@/components/shared/public-shell';
import { RichTextContent } from '@/components/shared/rich-text-content';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getPublicPostZipUrl, resolveApiMediaUrl, usePublicPostDetailQuery } from '../api';

const PERIOD_BADGE_LABEL: Record<PostPeriod, string> = {
  daily: 'BERITA HARIAN',
  weekly: 'BERITA MINGGUAN',
  monthly: 'BERITA BULANAN',
};

const PERIOD_SHORT_LABEL: Record<PostPeriod, string> = {
  daily: 'Harian',
  weekly: 'Mingguan',
  monthly: 'Bulanan',
};

function formatDateLongId(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function formatDateShortId(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function estimateReadingMinutes(htmlOrText: string): number {
  const plain = htmlOrText
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return 1;
  const words = plain.split(' ').filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function PublicNewsDetailPage({ slug }: { slug: string }) {
  const query = usePublicPostDetailQuery(slug);
  const [shareUrl, setShareUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    setShareUrl(window.location.href);
    setLightboxIndex(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [slug]);

  const post = query.data;

  const photos = useMemo(() => post?.photos ?? [], [post?.photos]);
  const relatedPosts = useMemo(() => post?.relatedPosts ?? [], [post?.relatedPosts]);
  const attachedDocuments = useMemo(() => post?.attachedDocuments ?? [], [post?.attachedDocuments]);

  const coverPhotoIndex = useMemo(() => {
    if (photos.length === 0) return -1;
    const idx = photos.findIndex((p) => p.isCover);
    return idx >= 0 ? idx : 0;
  }, [photos]);

  const coverPhoto = coverPhotoIndex >= 0 ? photos[coverPhotoIndex] : null;

  const readingMinutes = useMemo(
    () => estimateReadingMinutes(post?.content ?? ''),
    [post?.content],
  );

  const handleCopyLink = async () => {
    const targetUrl = shareUrl || (typeof window !== 'undefined' ? window.location.href : '');
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback bila clipboard API tidak tersedia di context non-HTTPS
      const input = document.createElement('input');
      input.value = targetUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  if (query.isPending) {
    return (
      <PublicShell>
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
          <div className="h-4 w-72 animate-pulse rounded bg-muted" />
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="h-[540px] animate-pulse rounded-xl border border-border bg-card lg:col-span-8" />
            <div className="space-y-4 lg:col-span-4">
              <div className="h-56 animate-pulse rounded-xl border border-border bg-card" />
              <div className="h-56 animate-pulse rounded-xl border border-border bg-card" />
            </div>
          </div>
        </div>
      </PublicShell>
    );
  }

  if (query.isError || !post) {
    return (
      <PublicShell>
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-sm font-medium text-destructive">
            {query.error instanceof Error ? query.error.message : 'Berita tidak ditemukan.'}
          </p>
          <Link to="/berita">
            <Button variant="outline" size="sm">
              <ArrowLeft />
              Kembali ke Portal Warta
            </Button>
          </Link>
        </div>
      </PublicShell>
    );
  }

  const heroImageUrl = resolveApiMediaUrl(coverPhoto?.fileUrl || post.thumbnailUrl);
  const heroCaption = coverPhoto?.caption?.trim() || post.thumbnailCaption?.trim() || null;
  const authorInitial = (post.authorName?.trim()?.[0] ?? 'A').toUpperCase();
  const displayPublishedDate = formatDateLongId(post.publishedAt ?? post.createdAt);
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(post.title);
  const activeLightboxPhoto =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < photos.length
      ? photos[lightboxIndex]
      : null;

  return (
    <PublicShell>
      {/* Main 2-Column Editorial Container */}
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:py-7">
        {/* Inline Breadcrumb Strip (sesuai referensi editorial) */}
        <nav
          aria-label="Navigasi breadcrumb berita"
          className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"
        >
          <Link
            to="/"
            className="inline-flex items-center gap-1 transition-colors hover:text-primary"
          >
            <Home className="h-3 w-3 shrink-0" />
            <span>Beranda</span>
          </Link>
          <span aria-hidden="true">/</span>
          <Link to="/berita" className="transition-colors hover:text-primary">
            Warta &amp; Liputan
          </Link>
          <span aria-hidden="true">/</span>
          <Link to="/berita" className="transition-colors hover:text-primary">
            {post.categoryName}
          </Link>
          <span aria-hidden="true">/</span>
          <span className="max-w-[260px] truncate font-semibold text-foreground sm:max-w-md">
            {post.title}
          </span>
        </nav>

        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* LEFT: Main Article Card */}
          <article className="min-w-0 lg:col-span-8">
            <Card className="overflow-hidden rounded-2xl border-border/80 shadow-xs">
              {/* Article Header */}
              <div className="space-y-4 border-b border-border/70 p-5 sm:p-7">
                {/* Badges Row */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[var(--info-border)] bg-[var(--info-bg)] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--info-fg)]">
                    {post.categoryName}
                  </span>
                  <span className="inline-flex items-center whitespace-nowrap rounded-md border border-border bg-muted/60 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {PERIOD_BADGE_LABEL[post.period] ?? 'BERITA'}
                  </span>
                  {post.isFeatured ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[var(--destructive)] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-white shadow-2xs">
                      <Star className="h-2.5 w-2.5 fill-current" />
                      <span>Berita Utama</span>
                    </span>
                  ) : null}
                </div>

                {/* Headline */}
                <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-[30px]">
                  {post.title}
                </h1>

                {/* Author, Published Date, Views & Reading Time */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                      {authorInitial}
                    </span>
                    <span>{post.authorName}</span>
                  </span>
                  <span aria-hidden="true">•</span>
                  <span>{displayPublishedDate}</span>
                  <span aria-hidden="true">•</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Eye className="h-3.5 w-3.5" />
                    <span>{post.viewsCount} kali dibaca</span>
                  </span>
                  <span aria-hidden="true">•</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{readingMinutes} menit baca</span>
                  </span>
                </div>

                {/* Context Metadata Chips (Unit, Event Date, Location) */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground/85">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>{post.unitName}</span>
                  </span>
                  {post.eventDate ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground/85">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-success" />
                      <span>Acara: {formatDateShortId(post.eventDate)}</span>
                    </span>
                  ) : null}
                  {post.eventLocation ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground/85">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-destructive" />
                      <span>{post.eventLocation}</span>
                    </span>
                  ) : null}
                </div>

                {/* Photo Count Pill + Social Share Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3.5">
                  <div>
                    {photos.length > 0 ? (
                      <a
                        href="#galeri-dokumentasi"
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted/40"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-primary" />
                        <span>{photos.length} Foto Dokumentasi</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Publikasi Resmi {post.unitCode}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Bagikan:
                    </span>
                    <a
                      href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Bagikan ke WhatsApp"
                      aria-label="Bagikan ke WhatsApp"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-brand-whatsapp transition-colors hover:border-brand-whatsapp/50 hover:bg-brand-whatsapp/10"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className="h-3.5 w-3.5 fill-current"
                      >
                        <path d="M12.031 2C6.494 2 2 6.494 2 12.031c0 1.766.461 3.49 1.337 5.012L2 22l5.106-1.339a9.985 9.985 0 0 0 4.925 1.298h.004c5.536 0 10.031-4.495 10.031-10.031C22.066 6.494 17.567 2 12.031 2zm5.847 14.178c-.246.693-1.448 1.326-1.999 1.404-.512.076-1.179.108-1.903-.122-.438-.139-1.001-.325-1.724-.637-3.033-1.31-5.015-4.377-5.167-4.579-.151-.202-1.233-1.641-1.233-3.13 0-1.488.779-2.219 1.055-2.521.277-.302.605-.378.806-.378.202 0 .403.002.579.011.186.009.435-.071.681.519.252.605.856 2.093.932 2.244.075.151.126.328.025.529-.101.202-.151.328-.302.504-.151.176-.318.394-.454.529-.151.151-.309.315-.133.617.176.302.785 1.295 1.685 2.098 1.157 1.031 2.133 1.351 2.435 1.502.302.151.479.126.655-.076.176-.202.756-.882.957-1.184.202-.302.403-.252.68-.151.277.101 1.763.832 2.065.983.302.151.504.227.579.353.076.126.076.731-.17 1.424z" />
                      </svg>
                    </a>
                    <a
                      href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Bagikan ke Facebook"
                      aria-label="Bagikan ke Facebook"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-brand-facebook transition-colors hover:border-brand-facebook/50 hover:bg-brand-facebook/10"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className="h-3.5 w-3.5 fill-current"
                      >
                        <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
                      </svg>
                    </a>
                    <a
                      href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Bagikan ke X"
                      aria-label="Bagikan ke X"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-accent"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className="h-3.5 w-3.5 fill-current"
                      >
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                      </svg>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-accent"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3 w-3 text-success" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3 w-3" />
                          <span>Salin Tautan</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Article Body: Excerpt Callout + Hero Image + Rich Text Content */}
              <div className="space-y-6 p-5 sm:p-7">
                {/* Editorial Lead Excerpt */}
                {post.excerpt?.trim() ? (
                  <blockquote className="rounded-r-lg border-l-4 border-primary bg-primary/[0.04] px-4 py-3 text-sm italic leading-relaxed text-foreground/90">
                    {post.excerpt.trim()}
                  </blockquote>
                ) : null}

                {/* Hero Cover Figure */}
                {heroImageUrl ? (
                  <figure className="group relative overflow-hidden rounded-xl border border-border bg-muted/20">
                    <div className="relative">
                      <img
                        src={heroImageUrl}
                        alt={coverPhoto?.altText || post.title}
                        onClick={() => {
                          if (coverPhotoIndex >= 0) setLightboxIndex(coverPhotoIndex);
                        }}
                        className={`max-h-[460px] w-full object-cover ${coverPhotoIndex >= 0 ? 'cursor-zoom-in' : ''}`}
                      />
                      {coverPhotoIndex >= 0 ? (
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(coverPhotoIndex)}
                          aria-label="Perbesar foto sampul"
                          title="Lihat ukuran penuh"
                          className="absolute left-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-scrim/65 text-surface-inverse-foreground backdrop-blur-xs transition-opacity hover:bg-scrim/85"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                    {heroCaption ? (
                      <figcaption className="bg-surface-inverse px-4 py-2 text-center text-[11px] italic text-surface-inverse-muted">
                        {heroCaption}
                      </figcaption>
                    ) : null}
                  </figure>
                ) : null}

                {/* Rich Text Body */}
                <RichTextContent content={post.content} article />

                {/* Attached Public Documents (if any) */}
                {attachedDocuments.length > 0 ? (
                  <div className="space-y-3 border-t border-border/70 pt-6">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                      <FileText className="h-4 w-4" />
                      <span>Dokumen Resmi Terkait ({attachedDocuments.length})</span>
                    </div>
                    <div className="space-y-2">
                      {attachedDocuments.map((doc) => (
                        <div
                          key={doc.uuid}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 px-4 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-foreground">
                              {doc.title}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {doc.documentNumber ?? 'Dokumen Publik Terverifikasi'}
                            </div>
                          </div>
                          <Link to="/verify/$uuid" params={{ uuid: doc.uuid }}>
                            <Button size="sm">
                              <FileText />
                              {doc.customButtonLabel ?? 'Lihat & Verifikasi'}
                            </Button>
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Gallery Section (Bottom of Main Card, matching reference layout) */}
              {photos.length > 0 ? (
                <section
                  id="galeri-dokumentasi"
                  className="space-y-4 border-t border-border/70 bg-muted/15 p-5 sm:p-7"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-primary">
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span>Galeri Dokumentasi Kegiatan</span>
                      </div>
                      <h2 className="text-base font-bold text-foreground">
                        Dokumentasi Visual Acara ({photos.length} Foto)
                      </h2>
                      <p className="text-[11px] text-muted-foreground">
                        Klik pada foto untuk melihat ukuran penuh resolusi tinggi.
                      </p>
                    </div>

                    {post.allowPublicZipDownload ? (
                      <a
                        href={getPublicPostZipUrl(post.slug)}
                        className="inline-flex h-9 items-center gap-2 rounded-lg bg-surface-inverse px-3.5 text-xs font-semibold text-surface-inverse-foreground shadow-xs transition-colors hover:bg-surface-inverse-elevated dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh Paket Foto (.ZIP)</span>
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-white/15 px-1.5 text-[10px] font-bold tabular-nums">
                          {photos.length}
                        </span>
                      </a>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {photos.map((photo, idx) => {
                      const thumbUrl =
                        resolveApiMediaUrl(photo.thumbnailUrl || photo.fileUrl) ?? '';
                      const captionText = photo.caption?.trim() || 'Foto Dokumentasi Kegiatan';
                      return (
                        <div
                          key={photo.uuid}
                          className="group overflow-hidden rounded-xl border border-border bg-card shadow-2xs transition-all hover:border-primary/40 hover:shadow-sm"
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxIndex(idx)}
                            className="relative block w-full overflow-hidden bg-muted/30 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {photo.isCover ? (
                              <span className="absolute left-2 top-2 z-10 rounded-md bg-scrim/75 px-2 py-0.5 text-[10px] font-semibold text-surface-inverse-foreground backdrop-blur-xs">
                                Foto Sampul
                              </span>
                            ) : null}
                            <img
                              src={thumbUrl}
                              alt={photo.altText || captionText}
                              className="h-36 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              loading="lazy"
                            />
                          </button>
                          <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]">
                            <span
                              className="min-w-0 truncate text-muted-foreground"
                              title={captionText}
                            >
                              {captionText}
                            </span>
                            <button
                              type="button"
                              onClick={() => setLightboxIndex(idx)}
                              className="shrink-0 font-semibold text-primary hover:underline"
                            >
                              Buka
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}
            </Card>
          </article>

          {/* RIGHT: Sticky Sidebar Berita Terkait */}
          <aside className="min-w-0 space-y-3 lg:sticky lg:top-6 lg:col-span-4">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Berita Terkait
              </h2>
              <Link
                to="/berita"
                className="text-[11px] font-semibold text-primary transition-colors hover:underline"
              >
                Semua Warta
              </Link>
            </div>

            {relatedPosts.length === 0 ? (
              <Card className="rounded-xl border-dashed">
                <CardContent className="space-y-2 p-5 text-center">
                  <p className="text-xs text-muted-foreground">
                    Belum ada berita terkait lainnya yang dipublikasikan.
                  </p>
                  <Link to="/berita">
                    <Button variant="outline" size="sm">
                      Jelajahi Portal Warta
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3.5">
                {relatedPosts.map((item) => {
                  const thumb = resolveApiMediaUrl(item.thumbnailUrl);
                  return (
                    <Link
                      key={item.id}
                      to="/berita/$slug"
                      params={{ slug: item.slug }}
                      className="group block overflow-hidden rounded-xl border border-border bg-card shadow-2xs transition-all hover:border-primary/40 hover:shadow-sm"
                    >
                      <div className="p-2.5 pb-0">
                        <div className="relative overflow-hidden rounded-lg bg-muted/40">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={item.title}
                              className="h-36 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              loading="lazy"
                            />
                          ) : (
                            <div className="flex h-36 w-full items-center justify-center text-xs text-muted-foreground">
                              <ImageIcon className="mr-1.5 h-4 w-4 opacity-50" />
                              <span>Tanpa Sampul</span>
                            </div>
                          )}
                          {item.photosCount > 0 ? (
                            <span className="absolute bottom-2 right-2 rounded-md bg-scrim/75 px-2 py-0.5 text-[10px] font-semibold text-surface-inverse-foreground backdrop-blur-xs">
                              {item.photosCount} Foto
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-2 p-3">
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
                          <span className="tabular-nums">
                            {formatDateShortId(item.publishedAt ?? item.createdAt)}
                          </span>
                          <span>{PERIOD_SHORT_LABEL[item.period] ?? 'Berita'}</span>
                        </div>
                        <h3 className="line-clamp-2 text-xs font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
                          {item.title}
                        </h3>
                        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[10.5px]">
                          <span className="truncate font-semibold text-primary">
                            {item.categoryName}
                          </span>
                          <span className="shrink-0 font-semibold uppercase tracking-wide text-muted-foreground">
                            {item.unitCode}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* Centralized Smooth Lightbox Dialog for High-Resolution Gallery Photos */}
      <FormDialog
        open={activeLightboxPhoto !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setLightboxIndex(null);
        }}
        title={activeLightboxPhoto?.caption?.trim() || 'Dokumentasi Visual Kegiatan'}
        description={
          activeLightboxPhoto && lightboxIndex !== null
            ? `Foto ${lightboxIndex + 1} dari ${photos.length}${activeLightboxPhoto.isCover ? ' • Foto Sampul' : ''}`
            : undefined
        }
        widthClassName="max-w-4xl"
      >
        {activeLightboxPhoto && lightboxIndex !== null ? (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-lg border border-border bg-muted/20">
              <img
                src={resolveApiMediaUrl(activeLightboxPhoto.fileUrl) ?? ''}
                alt={activeLightboxPhoto.altText || post.title}
                className="max-h-[65vh] w-full object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={photos.length <= 1}
                  onClick={() =>
                    setLightboxIndex((prev) =>
                      prev === null ? 0 : (prev - 1 + photos.length) % photos.length,
                    )
                  }
                >
                  <ChevronLeft />
                  Sebelumnya
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={photos.length <= 1}
                  onClick={() =>
                    setLightboxIndex((prev) => (prev === null ? 0 : (prev + 1) % photos.length))
                  }
                >
                  Berikutnya
                  <ChevronRight />
                </Button>
              </div>
              <a
                href={resolveApiMediaUrl(activeLightboxPhoto.fileUrl) ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button type="button" size="sm">
                  <ExternalLink />
                  Buka Resolusi Penuh
                </Button>
              </a>
            </div>
          </div>
        ) : null}
      </FormDialog>
    </PublicShell>
  );
}
