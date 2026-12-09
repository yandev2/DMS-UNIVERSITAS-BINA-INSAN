import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions } from '@/features/posts/api';
import { PublicLandingPage } from '@/features/posts/components/public-landing-page';
import {
  buildCanonicalUrl,
  buildSeoHead,
  resolveAbsoluteSeoImageUrl,
  serializeJsonLd,
} from '@/lib/seo';

export const Route = createFileRoute('/')({
  loader: async ({ context }) => {
    const landing = await context.queryClient
      .ensureQueryData(publicLandingQueryOptions())
      .catch(() => undefined);
    return { landing };
  },
  head: ({ loaderData }) => {
    const settings = loaderData?.landing?.settings;
    const universityName = settings?.universityName?.trim() || 'Universitas Bina Insan';
    const systemName = settings?.systemName?.trim() || 'DMS UNIVBI';
    const tagline =
      settings?.systemTagline?.trim() || 'e-Arsip, Persuratan & Bank Data Borang Resmi';
    const title = `${systemName} — ${universityName}`;
    const description =
      settings?.heroSubtitle?.trim() ||
      `${tagline} ${universityName}. Pusat informasi dokumen publik, warta kegiatan kampus, dan arsip terverifikasi.`;
    const primaryImage = settings?.heroBannerUrl ?? settings?.universityLogoUrl;

    const seo = buildSeoHead({
      title,
      description,
      canonicalPath: '/',
      siteName: systemName,
      imageUrl: primaryImage,
      imageAlt: settings?.heroTitle?.trim() || title,
      type: 'website',
    });

    const homeUrl = buildCanonicalUrl('/');
    const logoUrl = resolveAbsoluteSeoImageUrl(settings?.universityLogoUrl);
    const socialSameAs = [
      settings?.socialInstagram,
      settings?.socialYoutube,
      settings?.socialFacebook,
      settings?.socialLinkedin,
      settings?.socialTwitter,
    ].filter((url): url is string => typeof url === 'string' && /^https?:\/\//i.test(url.trim()));

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'EducationalOrganization',
          ...(homeUrl ? { '@id': `${homeUrl}#organization`, url: homeUrl } : {}),
          name: universityName,
          ...(settings?.universityAcronym ? { alternateName: settings.universityAcronym } : {}),
          ...(logoUrl ? { logo: logoUrl } : {}),
          ...(settings?.campusEmail ? { email: settings.campusEmail } : {}),
          ...(settings?.campusPhone ? { telephone: settings.campusPhone } : {}),
          ...(settings?.campusAddress
            ? {
                address: {
                  '@type': 'PostalAddress',
                  streetAddress: settings.campusAddress,
                  addressCountry: 'ID',
                },
              }
            : {}),
          ...(socialSameAs.length > 0 ? { sameAs: socialSameAs } : {}),
        },
        {
          '@type': 'WebSite',
          ...(homeUrl ? { '@id': `${homeUrl}#website`, url: homeUrl } : {}),
          name: systemName,
          description,
          inLanguage: 'id-ID',
          ...(homeUrl ? { publisher: { '@id': `${homeUrl}#organization` } } : {}),
        },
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
  component: PublicLandingPage,
});
