import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import PizZip from 'pizzip';
import { env } from '../env.js';
import { withTempWorkspace } from '../files/storage.js';
import { logger } from '../logger.js';

const execFileAsync = promisify(execFile);

export function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Menggabungkan XML run `<w:r><w:t>` yang terpecah akibat spellcheck Word (`<w:proofErr/>`,
 * `<w:lang/>`, atau pemisahan ketikan) di dalam setiap paragraf `<w:p>` ketika mengandung placeholder `{...}`.
 */
export function coalesceAndSubstituteWordXml(
  xml: string,
  variables: Record<string, string>,
): string {
  // 1. Bersihkan tag proofErr / bookmark / rsid noise di sekitar teks
  const cleaned = xml.replace(/<w:proofErr\b[^>]*\/>/g, '');

  // 2. Untuk setiap paragraf <w:p>...</w:p>, gabungkan teks antar <w:t> jika ada placeholder terpecah
  const coalesced = cleaned.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (paragraph) => {
    const textMatches = Array.from(paragraph.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g));
    if (textMatches.length === 0) return paragraph;

    const combinedText = textMatches.map((m) => m[1] ?? '').join('');
    if (!combinedText.includes('{')) {
      return paragraph;
    }

    let replaced = combinedText;
    let didReplace = false;

    for (const [rawKey, rawValue] of Object.entries(variables)) {
      const safeVal = escapeXmlText(rawValue);
      const escapedKey = rawKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Mendukung format `${KEY}` maupun `{KEY}`
      const regex = new RegExp(`\\$?\\{${escapedKey}\\}`, 'g');
      if (regex.test(replaced)) {
        replaced = replaced.replace(regex, safeVal);
        didReplace = true;
      }
    }

    if (!didReplace) return paragraph;

    // Tempatkan seluruh hasil substitusi di node <w:t> pertama, kosongkan <w:t> berikutnya dalam paragraf ini
    let index = 0;
    return paragraph.replace(/<w:t(?:\s+[^>]*)?>[\s\S]*?<\/w:t>/g, () => {
      if (index === 0) {
        index++;
        return `<w:t xml:space="preserve">${replaced}</w:t>`;
      }
      index++;
      return '<w:t></w:t>';
    });
  });

  return coalesced;
}

/**
 * Memproses template `.docx` secara aman:
 * Menggabungkan XML runs yang terpecah & mengganti seluruh placeholder pada
 * `word/document.xml` serta seluruh `word/header*.xml` & `word/footer*.xml`.
 */
export function renderDocxTemplate(docxBuffer: Buffer, variables: Record<string, string>): Buffer {
  const zip = new PizZip(docxBuffer);
  const targetXmlPattern = /^word\/(document|header\d+|footer\d+)\.xml$/i;

  for (const fileName of Object.keys(zip.files)) {
    if (!targetXmlPattern.test(fileName)) continue;
    const entry = zip.file(fileName);
    if (!entry) continue;

    const xml = entry.asText();
    const updatedXml = coalesceAndSubstituteWordXml(xml, variables);
    zip.file(fileName, updatedXml);
  }

  return zip.generate({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  });
}

/**
 * Mengecek apakah binary LibreOffice (`soffice`) tersedia pada server saat ini.
 */
export async function checkLibreOfficeAvailable(): Promise<{
  available: boolean;
  version: string | null;
}> {
  try {
    const { stdout } = await execFileAsync(env.LIBREOFFICE_BIN, ['--version'], {
      timeout: 5_000,
    });
    return { available: true, version: stdout.trim() || 'installed' };
  } catch {
    return { available: false, version: null };
  }
}

/**
 * Mengonversi `.docx` ke PDF melalui LibreOffice headless dengan profil sementara terisolasi
 * (`-env:UserInstallation`) agar worker paralel tidak saling mengunci.
 */
export async function convertDocxToPdfWithLibreOffice(
  docxBuffer: Buffer,
  timeoutMs = 45_000,
): Promise<Buffer> {
  return withTempWorkspace('dms-univbi-lo-', async (ws) => {
    try {
      const profileDir = await ws.mkdir('profile');
      const inputPath = await ws.writeFile('source.docx', docxBuffer);
      const profileUrl = pathToFileURL(profileDir).href;

      await execFileAsync(
        env.LIBREOFFICE_BIN,
        [
          '--headless',
          '--nologo',
          '--nofirststartwizard',
          `-env:UserInstallation=${profileUrl}`,
          '--convert-to',
          'pdf',
          '--outdir',
          ws.dir,
          inputPath,
        ],
        { timeout: timeoutMs },
      );

      return await ws.readFile('source.pdf');
    } catch (err) {
      logger.error({ err }, 'Konversi DOCX -> PDF via LibreOffice headless gagal');
      throw err;
    }
  });
}
