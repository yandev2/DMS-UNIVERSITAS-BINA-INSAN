import { createFileRoute, notFound } from '@tanstack/react-router';
import {
  PublicPostNotFoundError,
  publicLandingQueryOptions,
  publicPostDetailQueryOptions,
} from '@/features/posts/api';
import { PublicNewsDetailPage } from '@/features/posts/components/public-news-detail-page';
import {
  buildCanonicalUrl,
  buildNoIndexRobotsMeta,
  buildSeoHead,
  resolveAbsoluteSeoImageUrl,
  serializeJsonLd,
  stripHtmlAndTruncate,
} from '@/lib/seo';

function toIsoDateString(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return undefined;
}

export const Route = createFileRoute('/berita/$slug')({
  loader: async ({ context, params }) => {
    const landingPromise = context.queryClient
      .ensureQueryData(publicLandingQueryOptions())
      .catch(() => undefined);

    let post;
    try {
      post = await context.queryClient.ensureQueryData(publicPostDetailQueryOptions(params.slug));
    } catch (err) {
      if (err instanceof PublicPostNotFoundError) {
        throw notFound();
      }
      post = undefined;
    }

    const landing = await landingPromise;
    return { landing, post };
  },
  head: ({ loaderData }) => {
    const post = loaderData?.post;
    if (!post) {
      return {
        meta: [{ title: 'Berita Tidak Ditemukan — Portal Resmi' }, ...buildNoIndexRobotsMeta()],
      };
    }

    const settings = loaderData?.landing?.settings;
    const siteName = settings?.systemName?.trim() || 'DMS UNIVBI';
    const universityName = settings?.universityName?.trim() || 'Universitas Bina Insan';
    const title = `${post.title} — ${siteName}`;
    const description =
      post.excerpt?.trim() ||
      stripHtmlAndTruncate(post.content, 165) ||
      `${post.title} — ${universityName}`;
    const canonicalPath = `/berita/${encodeURIComponent(post.slug)}`;
    const primaryImage =
      post.thumbnailUrl ??
      post.photos?.[0]?.fileUrl ??
      settings?.heroBannerUrl ??
      settings?.universityLogoUrl;
    const publishedIso = toIsoDateString(post.publishedAt ?? post.createdAt);

    const seo = buildSeoHead({
      title,
      description,
      canonicalPath,
      siteName,
      imageUrl: primaryImage,
      imageAlt: post.title,
      type: 'article',
      publishedTime: publishedIso,
      modifiedTime: publishedIso,
      section: post.categoryName,
      authorName: post.authorName,
    });

    const canonicalUrl = buildCanonicalUrl(canonicalPath);
    const homeUrl = buildCanonicalUrl('/');
    const newsIndexUrl = buildCanonicalUrl('/berita');
    const absoluteImageUrl = resolveAbsoluteSeoImageUrl(primaryImage);
    const absoluteLogoUrl = resolveAbsoluteSeoImageUrl(settings?.universityLogoUrl);

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'NewsArticle',
          headline: post.title,
          description: stripHtmlAndTruncate(description, 165),
          inLanguage: 'id-ID',
          ...(canonicalUrl
            ? { mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl } }
            : {}),
          ...(absoluteImageUrl ? { image: [absoluteImageUrl] } : {}),
          ...(publishedIso ? { datePublished: publishedIso, dateModified: publishedIso } : {}),
          articleSection: post.categoryName,
          author: {
            '@type': 'Person',
            name: post.authorName,
          },
          publisher: {
            '@type': 'EducationalOrganization',
            name: universityName,
            ...(absoluteLogoUrl ? { logo: { '@type': 'ImageObject', url: absoluteLogoUrl } } : {}),
          },
        },
        ...(homeUrl && newsIndexUrl && canonicalUrl
          ? [
              {
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Beranda', item: homeUrl },
                  { '@type': 'ListItem', position: 2, name: 'Warta & Acara', item: newsIndexUrl },
                  { '@type': 'ListItem', position: 3, name: post.title, item: canonicalUrl },
                ],
              },
            ]
          : []),
      ],
    };

    return {
      ...seo,
      headScripts: [
        {
          type: 'application/ld+json',
          children: serializeJsonLd(jsonLd),
        },
      ],
    };
  },
  component: PublicNewsDetailRoute,
});

function PublicNewsDetailRoute() {
  const { slug } = Route.useParams();
  return <PublicNewsDetailPage slug={slug} />;
}
