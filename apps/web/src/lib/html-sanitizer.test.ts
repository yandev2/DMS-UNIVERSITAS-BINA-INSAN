import { describe, expect, it } from 'vitest';
import { looksLikeRichHtml, sanitizeRichTextHtml } from './html-sanitizer';

describe('SSR rich text allowlist sanitizer', () => {
  it('membedakan markup HTML dan teks polos biasa', () => {
    expect(looksLikeRichHtml('<p>Berita resmi kampus</p>')).toBe(true);
    expect(looksLikeRichHtml('Pengumuman teks polos\nBaris kedua')).toBe(false);
  });

  it('membuang tag dan atribut berbahaya sambil mempertahankan format artikel yang aman', () => {
    const dirty = [
      '<p class="text-center text-red-500" onclick="alert(1)">Judul <strong>Resmi</strong></p>',
      '<script>window.__xss=1</script>',
      '<svg onload="alert(2)"><path d="M0 0" /></svg>',
      '<iframe src="https://evil.example"></iframe>',
      '<a href="java\tscript:alert(3)" onclick="hack()">Klik Berbahaya</a>',
      '<a href="https://univbinainsan.ac.id/warta" onmouseover="x()">Portal Resmi</a>',
    ].join('');

    const sanitized = sanitizeRichTextHtml(dirty);

    expect(sanitized).toContain('<p class="text-center">Judul <strong>Resmi</strong></p>');
    expect(sanitized).not.toContain('text-red-500');
    expect(sanitized).not.toContain('onclick');
    expect(sanitized).not.toContain('<script');
    expect(sanitized).not.toContain('<svg');
    expect(sanitized).not.toContain('<iframe');
    expect(sanitized).not.toContain('javascript:');
    expect(sanitized).toContain('<a>Klik Berbahaya</a>');
    expect(sanitized).toContain(
      '<a href="https://univbinainsan.ac.id/warta" target="_blank" rel="noopener noreferrer nofollow">Portal Resmi</a>',
    );
  });
});
