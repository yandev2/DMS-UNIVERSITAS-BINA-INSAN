export function slugifySafe(input: string, maxLength = 80): string {
  const cleaned = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');

  return cleaned || 'dokumen';
}

export function sanitizeCodeSegment(code: string): string {
  return (
    code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'UNIT'
  );
}

/**
 * Standar direktori & nama berkas E-Arsip (setara `DocumentNamingService` sistem lama):
 * - Direktori: `documents/{YYYY}/{MM}/{UNIT_CODE}`
 * - Nama file: `{YYYY}-{UNIT_CODE}-{CAT_CODE}-{slug_max_80}.{ext}`
 */
export function buildStandardDocumentPath(params: {
  unitCode: string;
  categoryCode: string;
  title: string;
  extension: string;
  date?: Date;
  suffix?: string;
}): { directory: string; fileName: string; relativePath: string } {
  const d = params.date ?? new Date();
  const year = String(d.getFullYear());
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const unit = sanitizeCodeSegment(params.unitCode);
  const cat = sanitizeCodeSegment(params.categoryCode);
  const slug = slugifySafe(params.title, 80);
  const ext = params.extension.replace(/^\./, '').toLowerCase();
  const suffixPart = params.suffix ? `-${slugifySafe(params.suffix, 24)}` : '';

  const directory = `documents/${year}/${month}/${unit}`;
  const fileName = `${year}-${unit}-${cat}-${slug}${suffixPart}.${ext}`;

  return {
    directory,
    fileName,
    relativePath: `${directory}/${fileName}`,
  };
}

export function buildStandardLetterPath(params: {
  kind: 'incoming' | 'outgoing';
  unitCode: string;
  subject: string;
  extension: string;
  date?: Date;
  suffix?: string;
}): { directory: string; fileName: string; relativePath: string } {
  const d = params.date ?? new Date();
  const year = String(d.getFullYear());
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const unit = sanitizeCodeSegment(params.unitCode);
  const cat = params.kind === 'incoming' ? 'SM' : 'SKL';
  const slug = slugifySafe(params.subject, 80);
  const ext = params.extension.replace(/^\./, '').toLowerCase();
  const suffixPart = params.suffix ? `-${slugifySafe(params.suffix, 24)}` : '';

  const directory = `letters/${params.kind}/${year}/${month}/${unit}`;
  const fileName = `${year}-${unit}-${cat}-${slug}${suffixPart}.${ext}`;

  return {
    directory,
    fileName,
    relativePath: `${directory}/${fileName}`,
  };
}
