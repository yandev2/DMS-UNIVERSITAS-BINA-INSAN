import { PDFDocument } from 'pdf-lib';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';
import { renderDocxTemplate } from './docx-processor.js';
import { stampPdfWithQr } from './pdf-stamper.js';

describe('PDF QR Stamper & DOCX XML Coalescing Engine', () => {
  it('stamps a real multi-page PDF with QR code and preserves page dimensions', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595.28, 841.89]); // A4 Portrait
    doc.addPage([841.89, 595.28]); // A4 Landscape
    const rawPdf = Buffer.from(await doc.save());

    const result = await stampPdfWithQr({
      pdfBuffer: rawPdf,
      documentNumber: '001/UNIVBI.FIT/SK-AKD/XII/2026',
      verifyUrl: 'https://arsip.univbinainsan.ac.id/verify/550e8400-e29b-41d4-a716-446655440000',
      subtitle: 'Disahkan: 03 Des 2026 | e-Arsip UNIVBI',
      position: 'footer',
    });

    expect(result.pageCount).toBe(2);
    expect(result.sha256).toHaveLength(64);
    expect(result.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(result.buffer.byteLength).toBeGreaterThan(rawPdf.byteLength);

    // Reload output PDF untuk memastikan struktur 100% valid & ukuran halaman terjaga
    const reloaded = await PDFDocument.load(result.buffer);
    expect(reloaded.getPageCount()).toBe(2);
    expect(Math.round(reloaded.getPage(0).getWidth())).toBe(595);
    expect(Math.round(reloaded.getPage(1).getWidth())).toBe(842);
  });

  it('coalesces split Word XML runs with proofErr and safely escapes XML entities', () => {
    const zip = new PizZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types></Types>');
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p>
            <w:r><w:t>Nomor: \${NOMOR_</w:t></w:r>
            <w:proofErr w:type="spellStart"/>
            <w:r><w:t>SURAT}</w:t></w:r>
            <w:proofErr w:type="spellEnd"/>
          </w:p>
          <w:p>
            <w:r><w:t>Pejabat: {PEJABAT}</w:t></w:r>
          </w:p>
        </w:body>
      </w:document>`,
    );

    const rendered = renderDocxTemplate(zip.generate({ type: 'nodebuffer' }), {
      NOMOR_SURAT: '015/UNIVBI.FIT/TI/SKL/XII/2026',
      PEJABAT: 'Rektor & Senat UNIVBI',
    });

    const outZip = new PizZip(rendered);
    const outXml = outZip.file('word/document.xml')?.asText() ?? '';

    expect(outXml).toContain('015/UNIVBI.FIT/TI/SKL/XII/2026');
    expect(outXml).toContain('Rektor &amp; Senat UNIVBI');
    expect(outXml).not.toContain('${NOMOR_SURAT}');
    expect(outXml).not.toContain('{PEJABAT}');
  });
});
