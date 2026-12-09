import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions, publicPostsQueryOptions } from '@/features/posts/api';
import { PublicNewsListPage } from '@/features/posts/components/public-news-list-page';
import { parseAdminListSearch } from '@/lib/route-search';
import { buildCanonicalUrl, buildSeoHead, serializeJsonLd } from '@/lib/seo';

export const Route = createFileRoute('/berita/')({
  validateSearch: parseAdminListSearch,
  loader: async ({ context }) => {
    const [landing] = await Promise.all([
      context.queryClient.ensureQueryData(publicLandingQueryOptions()).catch(() => undefined),
      context.queryClient
        .ensureQueryData(publicPostsQueryOptions({ page: 1 }))
        .catch(() => undefined),
    ]);
    return { landing };
  },
  head: ({ loaderData }) => {
    const settings = loaderData?.landing?.settings;
    const systemName = settings?.systemName?.trim() || 'DMS UNIVBI';
    const universityName = settings?.universityName?.trim() || 'Universitas Bina Insan';
    const title = `Warta & Acara — ${systemName}`;
    const description = `Portal warta berita, pengumuman resmi, informasi akademik, dan dokumentasi kegiatan ${universityName}.`;

    const seo = buildSeoHead({
      title,
      description,
      canonicalPath: '/berita',
      siteName: systemName,
      imageUrl: settings?.heroBannerUrl ?? settings?.universityLogoUrl,
      imageAlt: title,
      type: 'website',
    });

    const homeUrl = buildCanonicalUrl('/');
    const newsIndexUrl = buildCanonicalUrl('/berita');

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: title,
          description,
          inLanguage: 'id-ID',
          ...(newsIndexUrl ? { url: newsIndexUrl } : {}),
        },
        ...(homeUrl && newsIndexUrl
          ? [
              {
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Beranda', item: homeUrl },
                  { '@type': 'ListItem', position: 2, name: 'Warta & Acara', item: newsIndexUrl },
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
  component: PublicNewsListRoute,
});

function PublicNewsListRoute() {
  return <PublicNewsListPage />;
}
