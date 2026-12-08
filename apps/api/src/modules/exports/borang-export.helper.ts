import ExcelJS from 'exceljs';
import { sanitizeSpreadsheetCell } from '@dms/shared';

export interface BorangExportRowItem {
  evidenceId: number;
  evidenceUuid: string;
  sourceType: string;
  sourceId: number;
  criterionCode: string;
  criterionName: string;
  indicatorCode: string | null;
  mappingNote: string | null;
  categoryLabel: string;
  referenceNumber: string | null;
  title: string;
  description: string | null;
  unitId: number;
  unitCode: string;
  unitName: string;
  academicYearName: string | null;
  issuedDate: string | null;
  hasExpiry: boolean;
  expiredDate: string | null;
  signerName: string | null;
  signerPosition: string | null;
  fileDisk: string;
  filePath: string | null;
  fileExtension: string | null;
  fileSize: number | null;
  isAssessorAccessActive: boolean;
  assessorAccessStart: string | null;
  assessorAccessEnd: string | null;
  accreditationInstrument: string | null;
}

export interface BorangUnitPortalRow {
  unitId: number;
  unitCode: string;
  unitName: string;
  accreditationInstrument: string | null;
  isAssessorAccessActive: boolean;
  assessorAccessStart: string | null;
  assessorAccessEnd: string | null;
  totalDocs: number;
}

export interface DocumentExportRowItem {
  id: number;
  uuid: string;
  documentNumber: string | null;
  title: string;
  categoryName: string;
  unitCode: string;
  unitName: string;
  academicYearName: string | null;
  issuedDate: string | null;
  status: string;
  currentStep: number;
  totalSteps: number;
  visibility: string;
  hasExpiry: boolean;
  expiredDate: string | null;
  requiresWetSignature: boolean;
  isBorang: boolean;
  signerNameSnapshot: string | null;
  signerPositionSnapshot: string | null;
  approvedAt: Date | null;
  uploaderName: string;
  fileExtension: string | null;
  fileSize: number | null;
}

export interface IncomingLetterExportRowItem {
  id: number;
  agendaNumber: string | null;
  receivedDate: string;
  externalLetterNumber: string | null;
  externalLetterDate: string | null;
  senderName: string;
  subject: string;
  summary: string | null;
  unitCode: string;
  unitName: string;
  academicYearName: string | null;
  priority: string;
  status: string;
  currentStep: number;
  registrarName: string | null;
  hasFile: boolean;
}

export interface OutgoingLetterExportRowItem {
  id: number;
  letterNumber: string | null;
  letterDate: string;
  destinationOrganization: string;
  subject: string;
  unitCode: string;
  unitName: string;
  academicYearName: string | null;
  status: string;
  isBorang: boolean;
  signerNameSnapshot: string | null;
  signerPositionSnapshot: string | null;
  creatorName: string | null;
  hasFile: boolean;
}

function formatFileSizeLabel(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};

function applyBannerAndMeta(
  ws: ExcelJS.Worksheet,
  colCount: number,
  universityName: string,
  subtitle: string,
  metaRows: ReadonlyArray<ReadonlyArray<string>>,
): void {
  const r1 = ws.addRow([sanitizeSpreadsheetCell(universityName.toUpperCase())]);
  ws.mergeCells(1, 1, 1, colCount);
  r1.height = 28;
  r1.getCell(1).font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  r1.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
  r1.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const r2 = ws.addRow([sanitizeSpreadsheetCell(subtitle.toUpperCase())]);
  ws.mergeCells(2, 1, 2, colCount);
  r2.height = 22;
  r2.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF1E3A8A' } };
  r2.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  r2.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  for (const mRow of metaRows) {
    const row = ws.addRow(mRow.map((v) => sanitizeSpreadsheetCell(v)));
    row.height = 18;
    row.eachCell((cell, colIdx) => {
      cell.font = { size: 9, bold: colIdx % 2 === 1, color: { argb: 'FF334155' } };
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    });
  }

  ws.addRow([]);
}

function styleTableHeader(row: ExcelJS.Row): void {
  row.height = 26;
  row.eachCell((cell) => {
    cell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function styleStatusCell(cell: ExcelJS.Cell, value: string): void {
  const lower = value.toLowerCase();
  if (
    lower.includes('disetujui') ||
    lower.includes('selesai') ||
    lower.includes('terbit') ||
    lower.includes('terbuka')
  ) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
    cell.font = { bold: true, size: 9, color: { argb: 'FF166534' } };
  } else if (
    lower.includes('menunggu') ||
    lower.includes('proses') ||
    lower.includes('distribusi') ||
    lower.includes('revisi')
  ) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
    cell.font = { bold: true, size: 9, color: { argb: 'FF92400E' } };
  } else if (
    lower.includes('ditolak') ||
    lower.includes('kadaluarsa') ||
    lower.includes('terkunci')
  ) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
    cell.font = { bold: true, size: 9, color: { argb: 'FF991B1B' } };
  } else if (lower.includes('internal') || lower.includes('penting')) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    cell.font = { bold: true, size: 9, color: { argb: 'FF1E40AF' } };
  }
}

export async function buildDocumentsExcelBuffer(params: {
  universityName: string;
  requestedBy: string;
  rows: readonly DocumentExportRowItem[];
  publicAppUrl: string;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = params.universityName;
  wb.created = new Date();

  const ws = wb.addWorksheet('Rekapitulasi Dokumen');
  const headers = [
    'No',
    'Nomor Surat',
    'Judul Naskah Dinas',
    'Kategori Dokumen',
    'Unit Kerja / Prodi',
    'Tahun Akademik',
    'Tanggal Terbit',
    'Status Dokumen',
    'Tahap Workflow',
    'Aksesibilitas',
    'Masa Berlaku',
    'TTD Basah',
    'Bukti Borang',
    'Pejabat Pengesah',
    'Pengunggah',
    'Berkas Fisik',
    'Tautan Verifikasi',
  ];

  const withFile = params.rows.filter((r) => Boolean(r.fileExtension)).length;
  const pct = params.rows.length > 0 ? Math.round((withFile / params.rows.length) * 100) : 0;

  applyBannerAndMeta(
    ws,
    headers.length,
    params.universityName,
    'REKAPITULASI DOKUMEN ARSIP & BORANG NASKAH DINAS',
    [
      [
        'Waktu Ekspor',
        new Date().toLocaleString('id-ID'),
        'Total Dokumen',
        `${params.rows.length} Naskah`,
        'Diminta Oleh',
        params.requestedBy,
      ],
      [
        'Kelengkapan Berkas',
        `${withFile}/${params.rows.length} Berkas (${pct}%)`,
        'Bukti Borang',
        `${params.rows.filter((r) => r.isBorang).length} Borang`,
        'Sumber',
        'Sistem e-Arsip',
      ],
    ],
  );

  styleTableHeader(ws.addRow(headers.map((h) => sanitizeSpreadsheetCell(h))));
  const baseUrl = params.publicAppUrl.replace(/\/+$/, '');

  params.rows.forEach((r, idx) => {
    const statusLabel =
      r.status === 'approved'
        ? 'Disetujui'
        : r.status === 'waiting_signature'
          ? 'Menunggu TTD'
          : r.status === 'pending'
            ? 'Menunggu Review'
            : r.status;
    const row = ws.addRow([
      idx + 1,
      sanitizeSpreadsheetCell(r.documentNumber ?? '-'),
      sanitizeSpreadsheetCell(r.title),
      sanitizeSpreadsheetCell(r.categoryName),
      sanitizeSpreadsheetCell(`[${r.unitCode}] ${r.unitName}`),
      sanitizeSpreadsheetCell(r.academicYearName ?? '-'),
      sanitizeSpreadsheetCell(r.issuedDate ?? '-'),
      sanitizeSpreadsheetCell(statusLabel),
      sanitizeSpreadsheetCell(`Tahap ${r.currentStep}/${r.totalSteps}`),
      sanitizeSpreadsheetCell(r.visibility),
      sanitizeSpreadsheetCell(r.hasExpiry ? `s.d. ${r.expiredDate ?? '-'}` : 'Permanen'),
      sanitizeSpreadsheetCell(r.requiresWetSignature ? 'Ya' : 'Tidak'),
      sanitizeSpreadsheetCell(r.isBorang ? 'Ya (Borang)' : 'Tidak'),
      sanitizeSpreadsheetCell(
        [r.signerNameSnapshot, r.signerPositionSnapshot].filter(Boolean).join(' — ') || '-',
      ),
      sanitizeSpreadsheetCell(r.uploaderName),
      sanitizeSpreadsheetCell(
        r.fileExtension
          ? `${r.fileExtension.toUpperCase()}${r.fileSize ? ` • ${formatFileSizeLabel(r.fileSize)}` : ''}`
          : 'Belum Ada',
      ),
      sanitizeSpreadsheetCell(`${baseUrl}/verify/${r.uuid}`),
    ]);
    row.eachCell((cell, colIdx) => {
      cell.border = THIN_BORDER;
      cell.font = { size: 9 };
      cell.alignment = {
        vertical: 'middle',
        wrapText: true,
        horizontal: colIdx === 1 ? 'center' : 'left',
      };
      if (colIdx === 8 || colIdx === 10) styleStatusCell(cell, String(cell.value ?? ''));
    });
  });

  const totalRow = ws.addRow([
    `TOTAL (${params.rows.length} Dokumen)`,
    '',
    `${params.rows.length} Naskah`,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    `${params.rows.filter((r) => r.isBorang).length} Borang`,
    '',
    '',
    `${withFile} Berkas Siap`,
    '',
  ]);
  totalRow.font = { bold: true, size: 9.5 };
  totalRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = THIN_BORDER;
  });

  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : i === 2 ? 34 : 20;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildIncomingLettersExcelBuffer(params: {
  universityName: string;
  requestedBy: string;
  rows: readonly IncomingLetterExportRowItem[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = params.universityName;
  wb.created = new Date();

  const ws = wb.addWorksheet('Agenda Surat Masuk');
  const headers = [
    'No',
    'Nomor Agenda Humas',
    'Tanggal Diterima',
    'Nomor Surat Pengirim',
    'Tgl Surat Pengirim',
    'Asal Surat / Pengirim',
    'Perihal & Ringkasan',
    'Unit Tujuan',
    'Tahun Akademik',
    'Sifat Surat',
    'Status Distribusi',
    'Tahap Disposisi',
    'Pendaftar (Humas)',
    'Berkas Fisik',
  ];

  const withFile = params.rows.filter((r) => r.hasFile).length;
  const completedCount = params.rows.filter((r) => r.status === 'completed').length;

  applyBannerAndMeta(
    ws,
    headers.length,
    params.universityName,
    'REKAPITULASI AGENDA & DISTRIBUSI SURAT MASUK (EKSTERNAL)',
    [
      [
        'Waktu Ekspor',
        new Date().toLocaleString('id-ID'),
        'Total Surat Masuk',
        `${params.rows.length} Surat (${completedCount} Selesai)`,
        'Diminta Oleh',
        params.requestedBy,
      ],
      [
        'Kelengkapan Berkas',
        `${withFile}/${params.rows.length} Berkas`,
        'Sumber',
        'Agenda Persuratan',
        '',
        '',
      ],
    ],
  );

  styleTableHeader(ws.addRow(headers.map((h) => sanitizeSpreadsheetCell(h))));

  params.rows.forEach((r, idx) => {
    const statusLabel = r.status === 'completed' ? 'Selesai Dibaca' : 'Dalam Distribusi';
    const perihal = r.summary ? `${r.subject} — ${r.summary}` : r.subject;
    const row = ws.addRow([
      idx + 1,
      sanitizeSpreadsheetCell(r.agendaNumber ?? '-'),
      sanitizeSpreadsheetCell(r.receivedDate),
      sanitizeSpreadsheetCell(r.externalLetterNumber ?? '-'),
      sanitizeSpreadsheetCell(r.externalLetterDate ?? '-'),
      sanitizeSpreadsheetCell(r.senderName),
      sanitizeSpreadsheetCell(perihal),
      sanitizeSpreadsheetCell(`[${r.unitCode}] ${r.unitName}`),
      sanitizeSpreadsheetCell(r.academicYearName ?? '-'),
      sanitizeSpreadsheetCell(r.priority),
      sanitizeSpreadsheetCell(statusLabel),
      sanitizeSpreadsheetCell(`Tahap ${r.currentStep}`),
      sanitizeSpreadsheetCell(r.registrarName ?? '-'),
      sanitizeSpreadsheetCell(r.hasFile ? 'PDF Stempel Agenda' : 'Belum Ada'),
    ]);
    row.eachCell((cell, colIdx) => {
      cell.border = THIN_BORDER;
      cell.font = { size: 9 };
      cell.alignment = {
        vertical: 'middle',
        wrapText: true,
        horizontal: colIdx === 1 ? 'center' : 'left',
      };
      if (colIdx === 10 || colIdx === 11) styleStatusCell(cell, String(cell.value ?? ''));
    });
  });

  const totalRow = ws.addRow([
    `TOTAL (${params.rows.length} Surat Masuk)`,
    '',
    '',
    '',
    '',
    '',
    `${params.rows.length} Surat`,
    '',
    '',
    '',
    `${completedCount} Selesai`,
    '',
    '',
    `${withFile} Berkas`,
  ]);
  totalRow.font = { bold: true, size: 9.5 };
  totalRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = THIN_BORDER;
  });

  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : i === 6 ? 34 : 20;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildOutgoingLettersExcelBuffer(params: {
  universityName: string;
  requestedBy: string;
  rows: readonly OutgoingLetterExportRowItem[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = params.universityName;
  wb.created = new Date();

  const ws = wb.addWorksheet('Agenda Surat Keluar');
  const headers = [
    'No',
    'Nomor Surat Resmi',
    'Tanggal Surat',
    'Tujuan Instansi',
    'Perihal',
    'Unit Pengusul',
    'Tahun Akademik',
    'Status Surat',
    'Bukti Borang',
    'Pejabat Pengesah',
    'Pembuat',
    'Berkas Fisik',
  ];

  const withFile = params.rows.filter((r) => r.hasFile).length;
  const publishedCount = params.rows.filter((r) => r.status === 'published').length;

  applyBannerAndMeta(
    ws,
    headers.length,
    params.universityName,
    'REKAPITULASI AGENDA SURAT KELUAR RESMI',
    [
      [
        'Waktu Ekspor',
        new Date().toLocaleString('id-ID'),
        'Total Surat Keluar',
        `${params.rows.length} Surat (${publishedCount} Terbit)`,
        'Diminta Oleh',
        params.requestedBy,
      ],
      [
        'Kelengkapan Berkas',
        `${withFile}/${params.rows.length} Berkas`,
        'Sumber',
        'Agenda Persuratan',
        '',
        '',
      ],
    ],
  );

  styleTableHeader(ws.addRow(headers.map((h) => sanitizeSpreadsheetCell(h))));

  params.rows.forEach((r, idx) => {
    const row = ws.addRow([
      idx + 1,
      sanitizeSpreadsheetCell(r.letterNumber ?? '-'),
      sanitizeSpreadsheetCell(r.letterDate),
      sanitizeSpreadsheetCell(r.destinationOrganization),
      sanitizeSpreadsheetCell(r.subject),
      sanitizeSpreadsheetCell(`[${r.unitCode}] ${r.unitName}`),
      sanitizeSpreadsheetCell(r.academicYearName ?? '-'),
      sanitizeSpreadsheetCell(r.status),
      sanitizeSpreadsheetCell(r.isBorang ? 'Ya (Borang)' : 'Tidak'),
      sanitizeSpreadsheetCell(
        [r.signerNameSnapshot, r.signerPositionSnapshot].filter(Boolean).join(' — ') || '-',
      ),
      sanitizeSpreadsheetCell(r.creatorName ?? '-'),
      sanitizeSpreadsheetCell(r.hasFile ? 'Tersedia' : 'Belum Ada'),
    ]);
    row.eachCell((cell, colIdx) => {
      cell.border = THIN_BORDER;
      cell.font = { size: 9 };
      cell.alignment = {
        vertical: 'middle',
        wrapText: true,
        horizontal: colIdx === 1 ? 'center' : 'left',
      };
      if (colIdx === 8) styleStatusCell(cell, String(cell.value ?? ''));
    });
  });

  const totalRow = ws.addRow([
    `TOTAL (${params.rows.length} Surat Keluar)`,
    '',
    '',
    '',
    `${params.rows.length} Surat`,
    '',
    '',
    `${publishedCount} Terbit`,
    '',
    '',
    '',
    `${withFile} Berkas`,
  ]);
  totalRow.font = { bold: true, size: 9.5 };
  totalRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = THIN_BORDER;
  });

  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : i === 4 ? 34 : 20;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildBorangExcelBuffer(params: {
  universityName: string;
  rows: readonly BorangExportRowItem[];
  unitPortals: readonly BorangUnitPortalRow[];
  publicAppUrl: string;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = params.universityName;
  wb.created = new Date();

  // ======================== SHEET 1: REKAPITULASI BORANG ========================
  const ws1 = wb.addWorksheet('Rekapitulasi Borang');
  const uniqueEvidenceCount = new Set(params.rows.map((r) => r.evidenceId)).size;
  const withFileCount = new Set(
    params.rows.filter((r) => Boolean(r.filePath)).map((r) => r.evidenceId),
  ).size;
  const completenessPct =
    uniqueEvidenceCount > 0 ? Math.round((withFileCount / uniqueEvidenceCount) * 100) : 0;

  const headers = [
    'No',
    'Kriteria Akreditasi',
    'Indikator / Butir & Catatan',
    'Kategori Naskah',
    'Nomor Surat Resmi',
    'Judul Dokumen & Ringkasan',
    'Program Studi / Unit',
    'Tahun Akademik',
    'Tgl Sah & Masa Berlaku',
    'Pejabat Pengesah',
    'Berkas Fisik',
    'Status Akses Asesor',
    'Tautan Bukti Asesor',
    'Verifikasi QR',
  ];

  applyBannerAndMeta(
    ws1,
    headers.length,
    params.universityName,
    'REKAPITULASI DOKUMEN BUKTI FISIK BORANG AKREDITASI (BAN-PT / LAM)',
    [
      [
        'Waktu Unduh',
        new Date().toLocaleString('id-ID'),
        'Dokumen Unik',
        `${uniqueEvidenceCount} Naskah`,
        'Pemetaan Butir',
        `${params.rows.length} Baris Butir`,
      ],
      [
        'Kelengkapan Berkas',
        `${withFileCount}/${uniqueEvidenceCount} Berkas (${completenessPct}%)`,
        'Sumber',
        'Bank Data Borang',
        '',
        '',
      ],
    ],
  );

  styleTableHeader(ws1.addRow(headers.map((h) => sanitizeSpreadsheetCell(h))));
  const dataStartRow = 6;
  const baseUrl = params.publicAppUrl.replace(/\/+$/, '');

  if (params.rows.length === 0) {
    const emptyRow = ws1.addRow([
      'Tidak ada dokumen bukti borang yang sesuai dengan filter saat ini.',
    ]);
    ws1.mergeCells(dataStartRow, 1, dataStartRow, headers.length);
    emptyRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    emptyRow.getCell(1).font = { italic: true, size: 9.5, color: { argb: 'FF64748B' } };
  }

  params.rows.forEach((r, idx) => {
    const criterionText = `${r.criterionCode} — ${r.criterionName}`;
    const indicatorText = [r.indicatorCode, r.mappingNote].filter(Boolean).join(' • ') || '-';
    const titleSummary = r.description ? `${r.title} — ${r.description}` : r.title;
    const dateValidity = r.hasExpiry
      ? `${r.issuedDate ?? '-'} (s.d. ${r.expiredDate ?? '-'})`
      : `${r.issuedDate ?? '-'} (Permanen)`;
    const signer = [r.signerName, r.signerPosition].filter(Boolean).join(' — ') || '-';
    const fileStatus = r.filePath
      ? `Tersedia (${(r.fileExtension ?? 'pdf').toUpperCase()}${r.fileSize ? `, ${formatFileSizeLabel(r.fileSize)}` : ''})`
      : 'Belum Ada Berkas';
    const assessorStatus = r.isAssessorAccessActive ? 'Akses Terbuka' : 'Terkunci';
    const assessorLink = `${baseUrl}/borang-asesor/${encodeURIComponent(r.unitCode)}`;
    const verifyLink = r.sourceType === 'document' ? `${baseUrl}/verify/${r.evidenceUuid}` : '-';

    const row = ws1.addRow([
      idx + 1,
      sanitizeSpreadsheetCell(criterionText),
      sanitizeSpreadsheetCell(indicatorText),
      sanitizeSpreadsheetCell(r.categoryLabel),
      sanitizeSpreadsheetCell(r.referenceNumber ?? '-'),
      sanitizeSpreadsheetCell(titleSummary),
      sanitizeSpreadsheetCell(`[${r.unitCode}] ${r.unitName}`),
      sanitizeSpreadsheetCell(r.academicYearName ?? '-'),
      sanitizeSpreadsheetCell(dateValidity),
      sanitizeSpreadsheetCell(signer),
      sanitizeSpreadsheetCell(fileStatus),
      sanitizeSpreadsheetCell(assessorStatus),
      sanitizeSpreadsheetCell(assessorLink),
      sanitizeSpreadsheetCell(verifyLink),
    ]);
    row.eachCell((cell, colIdx) => {
      cell.border = THIN_BORDER;
      cell.font = { size: 9 };
      cell.alignment = {
        vertical: 'middle',
        wrapText: true,
        horizontal: colIdx === 1 ? 'center' : 'left',
      };
      if (colIdx === 12) styleStatusCell(cell, String(cell.value ?? ''));
    });
  });

  const dataEndRow = dataStartRow + params.rows.length - 1;
  if (params.rows.length > 0) {
    const totalRow = ws1.addRow([
      'TOTAL',
      { formula: `COUNTA(B${dataStartRow}:B${dataEndRow})` },
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      { formula: `COUNTIF(K${dataStartRow}:K${dataEndRow},"Tersedia*")` },
      { formula: `COUNTIF(L${dataStartRow}:L${dataEndRow},"Akses Terbuka*")` },
      '',
      '',
    ]);
    totalRow.font = { bold: true, size: 9.5 };
    totalRow.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.border = THIN_BORDER;
    });
  }

  ws1.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : i === 5 ? 36 : i === 1 || i === 6 ? 28 : 22;
  });

  // ======================== SHEET 2: RINGKASAN & PORTAL ASESOR ========================
  const ws2 = wb.addWorksheet('Ringkasan & Portal Asesor');
  applyBannerAndMeta(ws2, 6, params.universityName, 'RINGKASAN KELENGKAPAN & PORTAL AKSES ASESOR', [
    [
      'Waktu Unduh',
      new Date().toLocaleString('id-ID'),
      'Total Kriteria',
      `${new Set(params.rows.map((r) => r.criterionCode)).size}`,
      'Total Unit',
      `${params.unitPortals.length}`,
    ],
  ]);

  ws2.addRow([
    sanitizeSpreadsheetCell('BAGIAN A — REKAPITULASI KELENGKAPAN PER KRITERIA AKREDITASI'),
  ]).font = {
    bold: true,
    size: 10,
  };
  styleTableHeader(
    ws2.addRow(
      [
        'Kode Kriteria',
        'Nama Kriteria',
        'Pemetaan Butir',
        'Dokumen Unik',
        'Berkas Fisik',
        'Kelengkapan (%)',
      ].map((h) => sanitizeSpreadsheetCell(h)),
    ),
  );

  const critMap = new Map<
    string,
    { code: string; name: string; mappings: number; uniqueIds: Set<number>; fileIds: Set<number> }
  >();
  for (const r of params.rows) {
    const key = r.criterionCode;
    const entry = critMap.get(key) ?? {
      code: r.criterionCode,
      name: r.criterionName,
      mappings: 0,
      uniqueIds: new Set<number>(),
      fileIds: new Set<number>(),
    };
    entry.mappings++;
    entry.uniqueIds.add(r.evidenceId);
    if (r.filePath) entry.fileIds.add(r.evidenceId);
    critMap.set(key, entry);
  }

  for (const c of critMap.values()) {
    const uniq = c.uniqueIds.size;
    const withF = c.fileIds.size;
    const pct = uniq > 0 ? Math.round((withF / uniq) * 100) : 0;
    const row = ws2.addRow([
      sanitizeSpreadsheetCell(c.code),
      sanitizeSpreadsheetCell(c.name),
      c.mappings,
      uniq,
      withF,
      `${pct}%`,
    ]);
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.font = { size: 9 };
    });
  }

  ws2.addRow([]);
  ws2.addRow([
    sanitizeSpreadsheetCell('BAGIAN B — STATUS PORTAL AKSES ASESOR PER UNIT / PRODI'),
  ]).font = {
    bold: true,
    size: 10,
  };
  styleTableHeader(
    ws2.addRow(
      [
        'Kode Unit',
        'Unit / Program Studi',
        'Instrumen',
        'Status Portal',
        'Masa Akses',
        'Jumlah Dokumen',
      ].map((h) => sanitizeSpreadsheetCell(h)),
    ),
  );

  for (const u of params.unitPortals) {
    const windowStr =
      u.assessorAccessStart || u.assessorAccessEnd
        ? `${u.assessorAccessStart ?? '-'} s.d. ${u.assessorAccessEnd ?? '-'}`
        : '-';
    const row = ws2.addRow([
      sanitizeSpreadsheetCell(u.unitCode),
      sanitizeSpreadsheetCell(u.unitName),
      sanitizeSpreadsheetCell(u.accreditationInstrument ?? '-'),
      sanitizeSpreadsheetCell(u.isAssessorAccessActive ? 'Akses Terbuka' : 'Terkunci'),
      sanitizeSpreadsheetCell(windowStr),
      u.totalDocs,
    ]);
    row.eachCell((cell, colIdx) => {
      cell.border = THIN_BORDER;
      cell.font = { size: 9 };
      if (colIdx === 4) styleStatusCell(cell, String(cell.value ?? ''));
    });
  }

  ws2.columns.forEach((col, i) => {
    col.width = i === 1 ? 34 : 22;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function buildBorangCatalogText(params: {
  universityName: string;
  rows: readonly (BorangExportRowItem & { archivePath?: string })[];
  generatedAt: Date;
}): string {
  const lines: string[] = [
    '========================================================================',
    `${params.universityName.toUpperCase()}`,
    'KATALOG BUKTI BORANG AKREDITASI (BUNDEL ARSIP FISIK)',
    `Tanggal Dibuat : ${params.generatedAt.toLocaleString('id-ID')}`,
    `Total Berkas   : ${params.rows.length}`,
    '========================================================================',
    '',
  ];

  params.rows.forEach((r, idx) => {
    lines.push(
      `${idx + 1}. [${r.criterionCode}] ${r.title}`,
      `   Unit        : [${r.unitCode}] ${r.unitName}`,
      `   Nomor Resmi : ${r.referenceNumber ?? '-'}`,
      `   Kategori    : ${r.categoryLabel}`,
      `   Berkas ZIP  : ${r.archivePath ?? '-'}`,
      '',
    );
  });

  return lines.join('\n');
}

export function buildStandardCatalogText(params: {
  universityName: string;
  moduleLabel: string;
  items: ReadonlyArray<{
    title: string;
    refNumber: string;
    unitLabel: string;
    archivePath: string;
  }>;
  generatedAt: Date;
}): string {
  const lines: string[] = [
    '========================================================================',
    `${params.universityName.toUpperCase()}`,
    `KATALOG EKSPOR ARSIP — ${params.moduleLabel.toUpperCase()}`,
    `Tanggal Dibuat : ${params.generatedAt.toLocaleString('id-ID')}`,
    `Total Berkas   : ${params.items.length}`,
    '========================================================================',
    '',
  ];

  params.items.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. ${item.title}`,
      `   Nomor       : ${item.refNumber}`,
      `   Unit        : ${item.unitLabel}`,
      `   Berkas ZIP  : ${item.archivePath}`,
      '',
    );
  });

  return lines.join('\n');
}
