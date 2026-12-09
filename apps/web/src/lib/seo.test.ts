import { describe, expect, it } from 'vitest';
import {
  buildCanonicalUrl,
  buildNoIndexRobotsMeta,
  buildSeoHead,
  isSeoIndexablePath,
  resolveAbsoluteSeoImageUrl,
  serializeJsonLd,
  stripHtmlAndTruncate,
} from './seo';

describe('SEO policy & helpers', () => {
  it('hanya mengizinkan indexing untuk /, /berita, dan /berita/<slug>', () => {
    expect(isSeoIndexablePath('/')).toBe(true);
    expect(isSeoIndexablePath('/berita')).toBe(true);
    expect(isSeoIndexablePath('/berita/seminar-nasional-2026')).toBe(true);

    expect(isSeoIndexablePath('/berita/')).toBe(false);
    expect(isSeoIndexablePath('/login')).toBe(false);
    expect(isSeoIndexablePath('/admin')).toBe(false);
    expect(isSeoIndexablePath('/admin/documents')).toBe(false);
    expect(isSeoIndexablePath('/izin-penelitian')).toBe(false);
    expect(isSeoIndexablePath('/izin-penelitian/status')).toBe(false);
    expect(isSeoIndexablePath('/verify/123e4567')).toBe(false);
    expect(isSeoIndexablePath('/bukti-borang/abc')).toBe(false);
  });

  it('menghasilkan meta robots noindex, nofollow yang ketat', () => {
    expect(buildNoIndexRobotsMeta()).toEqual([{ name: 'robots', content: 'noindex, nofollow' }]);
  });

  it('melakukan sanitasi XSS pada serialisasi JSON-LD', () => {
    const serialized = serializeJsonLd({
      headline: 'Berita </script><script>alert(1)</script> & Info',
    });

    expect(serialized).not.toContain('</script>');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('\\u0026');
  });

  it('membersihkan tag HTML dan memotong meta description dengan aman', () => {
    const raw =
      '<style>.x{color:red}</style><p>Universitas <strong>Bina Insan</strong> &amp; Arsip Digital Terpadu untuk kemajuan akademik &ldquo;kampus&rdquo;.</p><script>alert(1)</script>';
    const text = stripHtmlAndTruncate(raw, 80);

    expect(text).not.toContain('<');
    expect(text).not.toContain('alert(1)');
    expect(text).toContain('Universitas Bina Insan & Arsip');
    expect(text.length).toBeLessThanOrEqual(80);
  });

  it('membangun canonical URL, og:image absolut, dan article meta lengkap', () => {
    expect(buildCanonicalUrl('/berita/wisuda-2026/', 'https://dms.ryandev.cloud/')).toBe(
      'https://dms.ryandev.cloud/berita/wisuda-2026',
    );
    expect(
      resolveAbsoluteSeoImageUrl(
        '/api/v1/public/media/posts/cover.webp',
        'https://dms.ryandev.cloud',
      ),
    ).toBe('https://dms.ryandev.cloud/api/v1/public/media/posts/cover.webp');

    const head = buildSeoHead({
      title: 'Wisuda Sarjana — DMS UNIVBI',
      description: '<p>Rapat senat terbuka dalam rangka wisuda sarjana.</p>',
      canonicalPath: '/berita/wisuda-sarjana',
      siteName: 'DMS UNIVBI',
      imageUrl: '/api/v1/public/media/posts/wisuda.webp',
      imageAlt: 'Wisuda Sarjana',
      type: 'article',
      publishedTime: '2026-12-08T10:00:00.000Z',
      modifiedTime: '2026-12-08T10:00:00.000Z',
      section: 'Akademik',
      authorName: 'Humas UNIVBI',
      originOverride: 'https://dms.ryandev.cloud',
    });

    expect(head.links).toEqual([
      { rel: 'canonical', href: 'https://dms.ryandev.cloud/berita/wisuda-sarjana' },
    ]);
    expect(head.meta).toContainEqual({
      name: 'robots',
      content: 'index, follow, max-image-preview:large, max-snippet:-1',
    });
    expect(head.meta).toContainEqual({
      property: 'og:image',
      content: 'https://dms.ryandev.cloud/api/v1/public/media/posts/wisuda.webp',
    });
    expect(head.meta).toContainEqual({ property: 'article:section', content: 'Akademik' });
    expect(head.meta).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' });
  });
});
