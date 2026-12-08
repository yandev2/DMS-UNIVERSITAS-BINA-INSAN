import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';
import {
  assertSafeArchiveEntry,
  validateOfficeOrPdfBuffer,
  validatePdfBuffer,
  validateWordBuffer,
} from './file-validator.js';
import { assertSafeRelativePath } from './storage.js';

function createMinimalDocxBuffer(includeMacro = false): Buffer {
  const zip = new PizZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types></Types>');
  zip.file('word/document.xml', '<?xml version="1.0"?><w:document><w:body/></w:document>');
  if (includeMacro) {
    zip.file('word/vbaProject.bin', 'FAKE_MACRO_BINARY');
  }
  return zip.generate({ type: 'nodebuffer' });
}

describe('File Validator & Magic-Bytes Security', () => {
  it('accepts valid PDF magic bytes and rejects fake PDF', () => {
    const validPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const result = validatePdfBuffer(validPdf, 'sk-rektor.pdf');
    expect(result.extension).toBe('pdf');
    expect(result.mimeType).toBe('application/pdf');

    const fakePdf = Buffer.from('<html><script>alert(1)</script></html>');
    expect(() => validatePdfBuffer(fakePdf, 'fake.pdf')).toThrow(/%PDF-/);
    expect(() => validatePdfBuffer(Buffer.alloc(0), 'empty.pdf')).toThrow(/kosong/);
  });

  it('accepts clean .docx and rejects macro-infected .docx (word/vbaProject.bin)', () => {
    const cleanDocx = createMinimalDocxBuffer(false);
    expect(validateWordBuffer(cleanDocx, 'template.docx').extension).toBe('docx');

    const macroDocx = createMinimalDocxBuffer(true);
    expect(() => validateWordBuffer(macroDocx, 'macro.docx')).toThrow(/vbaProject\.bin/i);
  });

  it('validates legacy .doc OLE2 8-byte header', () => {
    const validDoc = Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.from('payload'),
    ]);
    expect(validateOfficeOrPdfBuffer(validDoc, 'lama.doc').extension).toBe('doc');
    expect(() => validateWordBuffer(Buffer.from('NOT_OLE2'), 'fake.doc')).toThrow(/OLE2/);
  });

  it('blocks path traversal, Zip-Slip, and dangerous double extensions', () => {
    expect(() => assertSafeRelativePath('../.env')).toThrow();
    expect(() => assertSafeRelativePath('C:\\Windows\\system32')).toThrow();
    expect(assertSafeRelativePath('documents/2026/12/FIT/file.pdf')).toBe(
      'documents/2026/12/FIT/file.pdf',
    );

    expect(() => assertSafeArchiveEntry('../../etc/passwd')).toThrow(/Zip-Slip/);
    expect(() => assertSafeArchiveEntry('storage/shell.php.pdf')).toThrow(/berbahaya/);
    expect(() => assertSafeArchiveEntry('storage/.env')).toThrow(/terlarang/);
    expect(() => assertSafeArchiveEntry('storage/icon.svg')).toThrow(/berbahaya/);
    expect(() => assertSafeArchiveEntry('documents/2026/12/FIT/sk.pdf')).not.toThrow();
  });
});
