// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RichTextContent } from './rich-text-content';

afterEach(() => {
  cleanup();
});

describe('RichTextContent UI security & rendering', () => {
  it('merender konten teks polos lama secara aman tanpa memicu parser HTML', () => {
    const { container } = render(
      <RichTextContent content={'Pengumuman penting\nBaris kedua <script>alert(1)</script>'} />,
    );

    expect(container.textContent).toContain('Pengumuman penting');
    expect(container.querySelector('script')).toBeNull();
  });

  it('menghapus payload XSS (<script>, event handler, javascript: URL) namun mempertahankan markup aman', async () => {
    const dirtyHtml = [
      '<p class="text-center evil-class">Halo <strong>UNIVBI</strong></p>',
      '<script>window.__xss = true;</script>',
      '<img src="x" onerror="window.__xssImg = true" />',
      '<a href="javascript:alert(1)">Tautan Berbahaya</a>',
      '<a href="https://univbi.ac.id/berita">Tautan Resmi</a>',
    ].join('');

    const { container } = render(<RichTextContent content={dirtyHtml} />);

    await waitFor(() => {
      expect(container.querySelector('strong')?.textContent).toBe('UNIVBI');
    });

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();

    const paragraph = container.querySelector('p');
    expect(paragraph?.className).toBe('text-center');

    const links = Array.from(container.querySelectorAll('a'));
    const dangerousLink = links.find((a) => a.textContent === 'Tautan Berbahaya');
    expect(dangerousLink?.getAttribute('href')).toBeNull();

    const safeLink = links.find((a) => a.textContent === 'Tautan Resmi');
    expect(safeLink?.getAttribute('href')).toBe('https://univbi.ac.id/berita');
    expect(safeLink?.getAttribute('target')).toBe('_blank');
    expect(safeLink?.getAttribute('rel')).toBe('noopener noreferrer nofollow');
  });
});
