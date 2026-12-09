import { API_BASE_URL, APP_NAME, APP_URL } from '@/lib/env';

export interface SeoMetaTag {
  title?: string;
  name?: string;
  property?: string;
  content?: string;
}

export interface SeoLinkTag {
  rel: string;
  href: string;
}

export interface BuildSeoHeadOptions {
  title: string;
  description: string;
  canonicalPath: string;
  siteName?: string;
  imageUrl?: string | null;
  imageAlt?: string;
  type?: 'website' | 'article';
  publishedTime?: string | null;
  modifiedTime?: string | null;
  section?: string | null;
  authorName?: string | null;
  originOverride?: string | null;
}

const NOINDEX_ROBOTS_META: readonly SeoMetaTag[] = [
  { name: 'robots', content: 'noindex, nofollow' },
];

const INDEX_ROBOTS_CONTENT = 'index, follow, max-image-preview:large, max-snippet:-1';

/**
 * Mengembalikan daftar path publik yang secara eksplisit diizinkan untuk diindeks mesin pencari.
 * Sesuai kebijakan portal: HANYA `/` (Beranda), `/berita` (Warta & Acara), dan `/berita/<slug>`.
 */
export function isSeoIndexablePath(pathname: string): boolean {
  if (pathname === '/' || pathname === '/berita') {
    return true;
  }
  return pathname.startsWith('/berita/') && pathname.length > '/berita/'.length;
}

/**
 * Meta robots untuk seluruh halaman non-SEO (admin, login, izin penelitian, verifikasi, borang).
 */
export function buildNoIndexRobotsMeta(): SeoMetaTag[] {
  return NOINDEX_ROBOTS_META.map((item) => ({ ...item }));
}

export function resolvePublicSiteOrigin(originOverride?: string | null): string {
  const override = originOverride?.trim();
  if (override) {
    return override.replace(/\/+$/, '');
  }

  if (APP_URL) {
    return APP_URL.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }

  return '';
}

export function buildCanonicalUrl(
  pathname: string,
  originOverride?: string | null,
): string | undefined {
  const origin = resolvePublicSiteOrigin(originOverride);
  if (!origin) {
    return undefined;
  }
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${origin}${normalizedPath === '/' ? '/' : normalizedPath.replace(/\/+$/, '')}`;
}

export function resolveAbsoluteSeoImageUrl(
  pathOrUrl: string | null | undefined,
  originOverride?: string | null,
): string | undefined {
  const raw = pathOrUrl?.trim();
  if (!raw) {
    return undefined;
  }
  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
  const explicitOrigin = originOverride?.trim();
  if (explicitOrigin) {
    return `${explicitOrigin.replace(/\/+$/, '')}${normalizedPath}`;
  }
  if (API_BASE_URL && /^https?:\/\//i.test(API_BASE_URL)) {
    return `${API_BASE_URL.replace(/\/+$/, '')}${normalizedPath}`;
  }

  const origin = resolvePublicSiteOrigin();
  if (!origin) {
    return undefined;
  }
  const apiPrefix = API_BASE_URL ? API_BASE_URL.replace(/\/+$/, '') : '';
  return `${origin}${apiPrefix}${normalizedPath}`;
}

export function stripHtmlAndTruncate(input: string | null | undefined, maxLength = 160): string {
  if (!input) {
    return '';
  }

  const text = input
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length <= maxLength) {
    return text;
  }

  const sliced = text.slice(0, Math.max(0, maxLength - 3)).trimEnd();
  return `${sliced}...`;
}

/**
 * Serialisasi JSON-LD yang aman dari injeksi penutup `</script>` maupun karakter pemutus HTML.
 */
export function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildSeoHead(options: BuildSeoHeadOptions): {
  meta: SeoMetaTag[];
  links: SeoLinkTag[];
} {
  const siteName = options.siteName?.trim() || APP_NAME || 'DMS UNIVBI';
  const description = stripHtmlAndTruncate(options.description, 165);
  const canonicalUrl = buildCanonicalUrl(options.canonicalPath, options.originOverride);
  const imageUrl = resolveAbsoluteSeoImageUrl(options.imageUrl, options.originOverride);
  const type = options.type ?? 'website';

  const meta: SeoMetaTag[] = [
    { title: options.title },
    { name: 'robots', content: INDEX_ROBOTS_CONTENT },
    ...(description ? [{ name: 'description', content: description }] : []),
    { property: 'og:type', content: type },
    { property: 'og:locale', content: 'id_ID' },
    { property: 'og:site_name', content: siteName },
    { property: 'og:title', content: options.title },
    ...(description ? [{ property: 'og:description', content: description }] : []),
    ...(canonicalUrl ? [{ property: 'og:url', content: canonicalUrl }] : []),
    ...(imageUrl ? [{ property: 'og:image', content: imageUrl }] : []),
    ...(imageUrl && options.imageAlt
      ? [{ property: 'og:image:alt', content: options.imageAlt }]
      : []),
    {
      name: 'twitter:card',
      content: imageUrl ? 'summary_large_image' : 'summary',
    },
    { name: 'twitter:title', content: options.title },
    ...(description ? [{ name: 'twitter:description', content: description }] : []),
    ...(imageUrl ? [{ name: 'twitter:image', content: imageUrl }] : []),
  ];

  if (type === 'article') {
    if (options.publishedTime) {
      meta.push({ property: 'article:published_time', content: options.publishedTime });
    }
    if (options.modifiedTime) {
      meta.push({ property: 'article:modified_time', content: options.modifiedTime });
    }
    if (options.section) {
      meta.push({ property: 'article:section', content: options.section });
    }
    if (options.authorName) {
      meta.push({ property: 'article:author', content: options.authorName });
    }
  }

  const links: SeoLinkTag[] = canonicalUrl ? [{ rel: 'canonical', href: canonicalUrl }] : [];

  return { meta, links };
}
