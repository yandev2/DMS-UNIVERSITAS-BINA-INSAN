import path from 'node:path';
import PizZip from 'pizzip';
import { BadRequestError } from '../errors/app-error.js';

const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const OLE2_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // .doc OLE2
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // PK.. (.docx)

const DANGEROUS_EXTENSIONS = new Set([
  '.env',
  '.htaccess',
  '.php',
  '.phtml',
  '.phar',
  '.sh',
  '.bash',
  '.bat',
  '.cmd',
  '.ps1',
  '.exe',
  '.dll',
  '.msi',
  '.js',
  '.mjs',
  '.cjs',
  '.svg',
  '.html',
  '.htm',
  '.xhtml',
]);

export interface ValidatedFileResult {
  extension: 'pdf' | 'docx' | 'doc';
  mimeType: string;
  size: number;
}

/**
 * Validasi PDF (setara `PdfDocumentFileRule` sistem lama):
 * Cek ekstensi .pdf, ukuran > 0, batas ukuran maksimal, dan magic bytes `%PDF-`.
 */
export function validatePdfBuffer(
  buffer: Buffer,
  fileName: string,
  maxBytes = 25 * 1024 * 1024,
): ValidatedFileResult {
  const ext = path.extname(fileName).toLowerCase();
  if (ext !== '.pdf') {
    throw new BadRequestError('Berkas wajib berekstensi .pdf.');
  }
  if (buffer.byteLength === 0) {
    throw new BadRequestError('Berkas PDF kosong (0 byte).');
  }
  if (buffer.byteLength > maxBytes) {
    throw new BadRequestError(
      `Ukuran berkas PDF melebihi batas maksimal ${Math.floor(maxBytes / (1024 * 1024))} MB.`,
    );
  }
  if (
    buffer.byteLength < PDF_MAGIC.length ||
    !buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)
  ) {
    throw new BadRequestError('Signature header berkas bukan PDF yang valid (%PDF-).');
  }

  return {
    extension: 'pdf',
    mimeType: 'application/pdf',
    size: buffer.byteLength,
  };
}

/**
 * Validasi Microsoft Word (setara `WordDocumentFileRule` sistem lama):
 * - `.docx`: memastikan struktur ZIP valid + `[Content_Types].xml` + `word/document.xml`
 *            dan MENOLAK file bermakro (`word/vbaProject.bin`).
 * - `.doc`: memeriksa 8-byte OLE2 signature.
 */
export function validateWordBuffer(
  buffer: Buffer,
  fileName: string,
  maxBytes = 25 * 1024 * 1024,
): ValidatedFileResult {
  const ext = path.extname(fileName).toLowerCase();
  if (ext !== '.docx' && ext !== '.doc') {
    throw new BadRequestError('Berkas Word wajib berekstensi .docx atau .doc.');
  }
  if (buffer.byteLength === 0) {
    throw new BadRequestError('Berkas Word kosong (0 byte).');
  }
  if (buffer.byteLength > maxBytes) {
    throw new BadRequestError(
      `Ukuran berkas Word melebihi batas maksimal ${Math.floor(maxBytes / (1024 * 1024))} MB.`,
    );
  }

  if (ext === '.doc') {
    if (
      buffer.byteLength < OLE2_MAGIC.length ||
      !buffer.subarray(0, OLE2_MAGIC.length).equals(OLE2_MAGIC)
    ) {
      throw new BadRequestError('Signature header berkas .doc (OLE2) tidak valid.');
    }
    return {
      extension: 'doc',
      mimeType: 'application/msword',
      size: buffer.byteLength,
    };
  }

  // .docx check
  if (
    buffer.byteLength < ZIP_MAGIC.length ||
    !buffer.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC)
  ) {
    throw new BadRequestError('Signature header berkas .docx tidak valid.');
  }

  let zip: PizZip;
  try {
    zip = new PizZip(buffer);
  } catch {
    throw new BadRequestError('Berkas .docx rusak atau tidak dapat dibaca sebagai arsip OOXML.');
  }

  const entryNames = Object.keys(zip.files).map((name) => name.toLowerCase());
  const hasContentTypes = entryNames.includes('[content_types].xml');
  const hasMainDocument = entryNames.includes('word/document.xml');

  if (!hasContentTypes || !hasMainDocument) {
    throw new BadRequestError(
      'Struktur .docx tidak lengkap (wajib memiliki [Content_Types].xml dan word/document.xml).',
    );
  }

  const hasMacro = entryNames.some(
    (name) => name.includes('vbaproject.bin') || (name.endsWith('.bin') && name.includes('vba')),
  );
  if (hasMacro) {
    throw new BadRequestError(
      'Berkas Word bermakro (vbaProject.bin) ditolak demi keamanan sistem.',
    );
  }

  return {
    extension: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    size: buffer.byteLength,
  };
}

/**
 * Validasi gabungan untuk berkas naskah dinas (PDF / DOCX / DOC).
 */
export function validateOfficeOrPdfBuffer(
  buffer: Buffer,
  fileName: string,
  maxBytes = 25 * 1024 * 1024,
): ValidatedFileResult {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.pdf') {
    return validatePdfBuffer(buffer, fileName, maxBytes);
  }
  if (ext === '.docx' || ext === '.doc') {
    return validateWordBuffer(buffer, fileName, maxBytes);
  }
  throw new BadRequestError('Format berkas tidak didukung. Hanya menerima .pdf, .docx, atau .doc.');
}

/**
 * Proteksi Anti-Zip-Slip & Anti-Dangerous-File untuk arsip backup/restore ZIP.
 */
export function assertSafeArchiveEntry(entryName: string): void {
  if (!entryName || entryName.includes('\0')) {
    throw new BadRequestError('Nama entri arsip tidak valid.');
  }
  if (/^[a-zA-Z]:/.test(entryName) || entryName.startsWith('/') || entryName.startsWith('\\')) {
    throw new BadRequestError(`Path absolut terdeteksi di arsip: ${entryName}`);
  }

  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.split('/').some((seg) => seg === '..')) {
    throw new BadRequestError(`Zip-Slip path traversal terdeteksi: ${entryName}`);
  }

  const baseName = path.posix.basename(normalized).toLowerCase();
  if (baseName === '.env' || baseName === '.htaccess' || baseName.startsWith('.env.')) {
    throw new BadRequestError(`Berkas konfigurasi terlarang di arsip: ${entryName}`);
  }

  // Cek seluruh ekstensi berantai (anti double-extension seperti shell.php.pdf)
  const parts = baseName.split('.');
  if (parts.length > 1) {
    for (let i = 1; i < parts.length; i++) {
      const ext = `.${parts[i]}`;
      if (DANGEROUS_EXTENSIONS.has(ext)) {
        throw new BadRequestError(`Ekstensi berbahaya terdeteksi di arsip: ${entryName}`);
      }
    }
  }
}
