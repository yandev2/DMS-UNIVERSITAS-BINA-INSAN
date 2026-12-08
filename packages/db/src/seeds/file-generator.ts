import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

export type SeedFileExtension = 'pdf' | 'docx' | 'xlsx';

export interface SeedFileContentMeta {
  title: string;
  referenceNumber: string;
  unitCode: string;
  date: string;
  summary?: string;
}

export interface GeneratedSeedFileResult {
  relativePath: string;
  absolutePath: string;
  fileSize: number;
  sha256: string;
  mimeType: string;
  fileExtension: SeedFileExtension;
}

export const MIME_BY_EXTENSION: Record<SeedFileExtension, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    const idx = (crc ^ buf[i]!) & 0xff;
    crc = (CRC32_TABLE[idx]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .slice(0, 92);
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Menghasilkan berkas PDF 1.4 valid minimal dengan tabel xref akurat
 * sehingga dapat langsung dipratinjau di browser maupun divalidasi magic bytes (`%PDF-`).
 */
export function buildMinimalPdfBuffer(meta: SeedFileContentMeta): Buffer {
  const lines = [
    'UNIVERSITAS BINA INSAN (UNIVBI)',
    'SISTEM INFORMASI E-ARSIP & PERSURATAN (DMS UNIVBI)',
    '--------------------------------------------------------------------',
    `Judul     : ${meta.title}`,
    `Nomor     : ${meta.referenceNumber}`,
    `Unit      : ${meta.unitCode}`,
    `Tanggal   : ${meta.date}`,
    ...(meta.summary ? [`Ringkasan : ${meta.summary}`] : []),
    '--------------------------------------------------------------------',
    '[BERKAS SIMULASI SEEDER - DATA UJI COBA REAL CASE DMS UNIVBI]',
  ];

  const textOps = [
    'BT',
    '/F1 11 Tf',
    '50 760 Td',
    '16 TL',
    ...lines.map((line, i) => `${i === 0 ? '' : 'T* '}(${escapePdfText(line)}) Tj`),
    'ET',
  ].join('\n');

  const streamBuf = Buffer.from(textOps, 'latin1');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamBuf.length} >>\nstream\n${textOps}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  const chunks: Buffer[] = [Buffer.from(header, 'latin1')];
  const offsets: number[] = [0];
  let currentOffset = chunks[0]!.length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const objBuf = Buffer.from(obj, 'latin1');
    chunks.push(objBuf);
    currentOffset += objBuf.length;
  }

  const xrefStart = currentOffset;
  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefStart),
    '%%EOF\n',
  ];

  chunks.push(Buffer.from(xrefLines.join('\n'), 'latin1'));
  return Buffer.concat(chunks);
}

/**
 * Penulis ZIP standar minimal (DEFLATE) tanpa dependensi eksternal
 * untuk menghasilkan berkas OOXML `.docx` dan `.xlsx` valid (`PK\x03\x04`).
 */
export function buildMinimalZipBuffer(
  entries: ReadonlyArray<{ name: string; content: string | Buffer }>,
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content, 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf);
    const checksum = crc32(rawBuf);

    // Local File Header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed (2.0)
    localHeader.writeUInt16LE(0, 6); // Flags
    localHeader.writeUInt16LE(8, 8); // Compression method: DEFLATE
    localHeader.writeUInt16LE(0, 10); // Mod time
    localHeader.writeUInt16LE(0, 12); // Mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localParts.push(localHeader, nameBuf, compressedBuf);

    // Central Directory Header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central dir signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0, 8); // Flags
    centralHeader.writeUInt16LE(8, 10); // Compression: DEFLATE
    centralHeader.writeUInt16LE(0, 12); // Mod time
    centralHeader.writeUInt16LE(0, 14); // Mod date
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk number start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Local header relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

/**
 * Menghasilkan berkas Microsoft Word `.docx` (OOXML) valid minimal.
 */
export function buildMinimalDocxBuffer(meta: SeedFileContentMeta): Buffer {
  const paragraphs = [
    'UNIVERSITAS BINA INSAN (UNIVBI)',
    `Judul: ${meta.title}`,
    `Nomor: ${meta.referenceNumber}`,
    `Unit: ${meta.unitCode} | Tanggal: ${meta.date}`,
    ...(meta.summary ? [meta.summary] : []),
    'Dokumen ini dibuat secara otomatis oleh seeder uji coba DMS UNIVBI.',
  ];

  const bodyXml = paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(p)}</w:t></w:r></w:p>`)
    .join('');

  return buildMinimalZipBuffer([
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}</w:body>
</w:document>`,
    },
  ]);
}

/**
 * Menghasilkan berkas Microsoft Excel `.xlsx` (OOXML) valid minimal.
 */
export function buildMinimalXlsxBuffer(meta: SeedFileContentMeta): Buffer {
  const rows: Array<[string, string]> = [
    ['Institusi', 'Universitas Bina Insan (UNIVBI)'],
    ['Judul Dokumen', meta.title],
    ['Nomor Dokumen', meta.referenceNumber],
    ['Unit Penerbit', meta.unitCode],
    ['Tanggal Terbit', meta.date],
    ['Ringkasan', meta.summary ?? 'Data rekap simulasi DMS UNIVBI'],
  ];

  const sheetRowsXml = rows
    .map(
      ([k, v], idx) =>
        `<row r="${idx + 1}"><c r="A${idx + 1}" t="inlineStr"><is><t>${escapeXml(k)}</t></is></c><c r="B${idx + 1}" t="inlineStr"><is><t>${escapeXml(v)}</t></is></c></row>`,
    )
    .join('');

  return buildMinimalZipBuffer([
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Data Arsip" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`,
    },
  ]);
}

export function generateSeedFileBuffer(
  extension: SeedFileExtension,
  meta: SeedFileContentMeta,
): Buffer {
  switch (extension) {
    case 'pdf':
      return buildMinimalPdfBuffer(meta);
    case 'docx':
      return buildMinimalDocxBuffer(meta);
    case 'xlsx':
      return buildMinimalXlsxBuffer(meta);
  }
}

/**
 * Menentukan root direktori storage private yang aktif dibaca oleh `apps/api`.
 */
export function resolveApiPrivateStorageDir(): string {
  const configured = process.env['STORAGE_PRIVATE_DIR'] ?? './storage/private';
  if (path.isAbsolute(configured)) {
    return configured;
  }
  const currentFileDir = path.dirname(fileURLToPath(import.meta.url));
  const monorepoRoot = path.resolve(currentFileDir, '../../../..');
  return path.resolve(monorepoRoot, 'apps/api', configured);
}

/**
 * Menulis berkas seed fisik valid ke direktori storage private API dan mengembalikan metadata integritasnya.
 */
export async function writeGeneratedSeedFile(
  relativePath: string,
  extension: SeedFileExtension,
  meta: SeedFileContentMeta,
): Promise<GeneratedSeedFileResult> {
  const normalizedRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const rootDir = resolveApiPrivateStorageDir();
  const absolutePath = path.resolve(rootDir, normalizedRel);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  const buffer = generateSeedFileBuffer(extension, meta);
  await fs.writeFile(absolutePath, buffer);

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return {
    relativePath: normalizedRel,
    absolutePath,
    fileSize: buffer.length,
    sha256,
    mimeType: MIME_BY_EXTENSION[extension],
    fileExtension: extension,
  };
}
