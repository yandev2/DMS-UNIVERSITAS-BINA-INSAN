import { describe, expect, it } from 'vitest';
import { detectPreviewKind, isPreviewableDocument } from './file-preview-panel';

describe('FilePreviewPanel Kind Detection', () => {
  it('detects PDF, DOCX, and image files accurately by MIME or extension', () => {
    expect(detectPreviewKind('sk-rektor.pdf', 'application/pdf')).toBe('pdf');
    expect(detectPreviewKind('lampiran.PDF', null)).toBe('pdf');
    expect(
      detectPreviewKind(
        'draft.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).toBe('docx');
    expect(detectPreviewKind('dokumentasi.webp', 'image/webp')).toBe('image');
    expect(isPreviewableDocument('sk-rektor.pdf', null)).toBe(true);
  });

  it('marks legacy .doc and archives as unsupported for inline browser preview', () => {
    expect(detectPreviewKind('arsip-lama.doc', 'application/msword')).toBe('unsupported');
    expect(detectPreviewKind('paket.zip', 'application/zip')).toBe('unsupported');
    expect(isPreviewableDocument('arsip-lama.doc', 'application/msword')).toBe(false);
  });
});
