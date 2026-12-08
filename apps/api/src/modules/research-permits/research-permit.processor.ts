import { eq, sql } from 'drizzle-orm';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { academicYears, outgoingLetters, researchPermitRequests, units } from '@dms/db/schema';
import type { OutgoingLetterStatus } from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import { db } from '../../core/db.js';
import { env } from '../../core/env.js';
import { NotFoundError } from '../../core/errors/app-error.js';
import { buildStandardLetterPath } from '../../core/files/document-naming.js';
import { readStorageFile, writeStorageFile } from '../../core/files/storage.js';
import { logger } from '../../core/logger.js';
import {
  generateAtomicOutgoingLetterNumber,
  resolveResearchPermitUnitSegment,
} from '../../core/numbering/document-numbering.js';
import {
  checkLibreOfficeAvailable,
  convertDocxToPdfWithLibreOffice,
  renderDocxTemplate,
} from '../../core/pdf-docx/docx-processor.js';
import { stampPdfWithQr } from '../../core/pdf-docx/pdf-stamper.js';

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function formatIndonesianDate(date: Date): string {
  const day = date.getUTCDate();
  const month = MONTHS_ID[date.getUTCMonth()] ?? 'Januari';
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export interface ResearchPermitTemplateContext {
  letterNumber: string;
  letterDate: Date;
  requestCode: string;
  studentName: string;
  nim: string;
  prodiName: string;
  fakultasName: string;
  degreeLevel: string;
  destinationAttention: string | null;
  researchLocation: string;
  researchTitle: string;
  academicYearName: string;
}

export function buildResearchPermitVariables(
  ctx: ResearchPermitTemplateContext,
): Record<string, string> {
  return {
    NOMOR_SURAT: ctx.letterNumber,
    TANGGAL_SURAT: formatIndonesianDate(ctx.letterDate),
    NAMA_MAHASISWA: ctx.studentName,
    NIM: ctx.nim,
    PRODI: ctx.prodiName,
    FAKULTAS: ctx.fakultasName,
    JENJANG: ctx.degreeLevel,
    TUJUAN_SURAT: ctx.destinationAttention?.trim() || ctx.researchLocation,
    LOKASI_PENELITIAN: ctx.researchLocation,
    JUDUL_PENELITIAN: ctx.researchTitle,
    KODE_PERMOHONAN: ctx.requestCode,
    TAHUN_AKADEMIK: ctx.academicYearName,
  };
}

/**
 * Resolusi template `.docx`: prioritaskan template milik Prodi; bila belum ada, fallback ke Fakultas induk.
 */
export function resolveEffectiveTemplate(
  prodi: { templatePath: string | null; templateName: string | null; code: string },
  faculty: { templatePath: string | null; templateName: string | null; code: string } | null,
): { path: string; name: string; source: 'prodi' | 'fakultas'; sourceUnitCode: string } | null {
  if (prodi.templatePath) {
    return {
      path: prodi.templatePath,
      name: prodi.templateName ?? 'template-prodi.docx',
      source: 'prodi',
      sourceUnitCode: prodi.code,
    };
  }
  if (faculty?.templatePath) {
    return {
      path: faculty.templatePath,
      name: faculty.templateName ?? 'template-fakultas.docx',
      source: 'fakultas',
      sourceUnitCode: faculty.code,
    };
  }
  return null;
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Menghasilkan dokumen PDF resmi standar UNIVBI ketika Prodi & Fakultas belum mengunggah template `.docx`.
 */
export async function buildFallbackResearchPermitPdf(
  vars: Record<string, string>,
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const { height } = page.getSize();
  let y = height - 60;

  page.drawText('UNIVERSITAS BINA INSAN (UNIVBI)', {
    x: 56,
    y,
    size: 14,
    font: fontBold,
    color: rgb(0.06, 0.14, 0.3),
  });
  y -= 18;
  page.drawText('SURAT PENGANTAR IZIN PENELITIAN MAHASISWA', {
    x: 56,
    y,
    size: 11,
    font: fontBold,
    color: rgb(0.15, 0.22, 0.32),
  });
  y -= 10;
  page.drawLine({
    start: { x: 56, y },
    end: { x: 539, y },
    thickness: 1.2,
    color: rgb(0.15, 0.22, 0.32),
  });

  y -= 26;
  const metaRows: Array<[string, string]> = [
    ['Nomor Surat', `: ${vars['NOMOR_SURAT'] ?? '-'}`],
    ['Kode Permohonan', `: ${vars['KODE_PERMOHONAN'] ?? '-'}`],
    ['Tanggal', `: ${vars['TANGGAL_SURAT'] ?? '-'}`],
    ['Perihal', ': Permohonan Izin Penelitian Mahasiswa'],
  ];

  for (const [label, val] of metaRows) {
    page.drawText(label, { x: 56, y, size: 10, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(val, { x: 165, y, size: 10, font: fontRegular, color: rgb(0.1, 0.1, 0.1) });
    y -= 16;
  }

  y -= 14;
  page.drawText(`Kepada Yth. ${vars['TUJUAN_SURAT'] ?? '-'}`, {
    x: 56,
    y,
    size: 10.5,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1),
  });
  y -= 15;
  page.drawText(`Di ${vars['LOKASI_PENELITIAN'] ?? '-'}`, {
    x: 56,
    y,
    size: 10,
    font: fontRegular,
    color: rgb(0.1, 0.1, 0.1),
  });

  y -= 28;
  page.drawText(
    'Dengan hormat, bersama ini kami mohon izin pelaksanaan penelitian mahasiswa berikut:',
    { x: 56, y, size: 10, font: fontRegular, color: rgb(0.1, 0.1, 0.1) },
  );

  y -= 24;
  const studentRows: Array<[string, string]> = [
    ['Nama Mahasiswa', `: ${vars['NAMA_MAHASISWA'] ?? '-'}`],
    ['NIM', `: ${vars['NIM'] ?? '-'}`],
    ['Program Studi', `: ${vars['PRODI'] ?? '-'} (${vars['JENJANG'] ?? 'S1'})`],
    ['Fakultas', `: ${vars['FAKULTAS'] ?? '-'}`],
    ['Tahun Akademik', `: ${vars['TAHUN_AKADEMIK'] ?? '-'}`],
  ];

  for (const [label, val] of studentRows) {
    page.drawText(label, { x: 70, y, size: 10, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(val, { x: 180, y, size: 10, font: fontRegular, color: rgb(0.1, 0.1, 0.1) });
    y -= 17;
  }

  y -= 6;
  page.drawText('Judul Penelitian', {
    x: 70,
    y,
    size: 10,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1),
  });
  const titleLines = wrapTextLines(vars['JUDUL_PENELITIAN'] ?? '-', 58);
  for (let i = 0; i < titleLines.length; i++) {
    const prefix = i === 0 ? ': ' : '  ';
    page.drawText(`${prefix}${titleLines[i] ?? ''}`, {
      x: 180,
      y,
      size: 10,
      font: fontRegular,
      color: rgb(0.1, 0.1, 0.1),
    });
    y -= 15;
  }

  y -= 24;
  page.drawText(
    'Demikian permohonan ini kami sampaikan. Atas perhatian dan kerja samanya diucapkan terima kasih.',
    { x: 56, y, size: 10, font: fontRegular, color: rgb(0.1, 0.1, 0.1) },
  );

  y -= 48;
  page.drawText(`Lubuklinggau, ${vars['TANGGAL_SURAT'] ?? ''}`, {
    x: 340,
    y,
    size: 10,
    font: fontRegular,
    color: rgb(0.1, 0.1, 0.1),
  });
  y -= 15;
  page.drawText('Humas & Tata Persuratan UNIVBI', {
    x: 340,
    y,
    size: 10,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1),
  });

  const saved = await pdfDoc.save();
  return Buffer.from(saved);
}

export interface ProcessResearchPermitResult {
  outgoingLetterId: number;
  letterNumber: string;
  requestCode: string;
  status: OutgoingLetterStatus;
  usedTemplateSource: 'prodi' | 'fakultas' | 'fallback_pdf';
}

/**
 * Inti pemrosesan atomik Izin Penelitian Mahasiswa:
 * 1. Mengunci per `unit_id` (PostgreSQL advisory lock + `SELECT ... FOR UPDATE`) agar aman dari race condition paralel.
 * 2. Menerbitkan nomor surat keluar bersegmen ganda `{KODE_FAKULTAS}/{KODE_PRODI}`.
 * 3. Merender template `.docx` Prodi (fallback Fakultas) -> konversi PDF via LibreOffice + stempel QR (atau fallback PDF resmi).
 * 4. Menyimpan hasil permanen ke `outgoing_letters` dan menghapus baris staging `research_permit_requests`.
 */
export async function processResearchPermitRequest(params: {
  requestId: number;
  actorId: number;
  requiresWetSignature?: boolean;
  letterDate?: string;
}): Promise<ProcessResearchPermitResult> {
  const [reqRow] = await db
    .select()
    .from(researchPermitRequests)
    .where(eq(researchPermitRequests.id, params.requestId))
    .limit(1);

  if (!reqRow) {
    throw new NotFoundError(
      `Permohonan izin penelitian #${params.requestId} tidak ditemukan atau sudah diterbitkan.`,
    );
  }

  const storedOpts = reqRow.generationOptions ?? {};
  const requiresWet =
    params.requiresWetSignature ??
    (typeof storedOpts['requiresWetSignature'] === 'boolean'
      ? storedOpts['requiresWetSignature']
      : false);
  const letterDateStr =
    params.letterDate ??
    (typeof storedOpts['letterDate'] === 'string'
      ? storedOpts['letterDate']
      : new Date().toISOString().slice(0, 10));
  const letterDateObj = new Date(`${letterDateStr}T00:00:00Z`);

  try {
    let result: ProcessResearchPermitResult | null = null;

    await db.transaction(async (tx) => {
      // Lock per unit_id agar antrean paralel pada Prodi yang sama selalu berurutan atomik
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`research-permit-unit:${reqRow.unitId}`}))`,
      );
      await tx.execute(sql`SELECT id FROM units WHERE id = ${reqRow.unitId} FOR UPDATE`);

      // Re-verify staging row belum diproses oleh worker lain
      const [stillExists] = await tx
        .select({ id: researchPermitRequests.id })
        .from(researchPermitRequests)
        .where(eq(researchPermitRequests.id, reqRow.id))
        .limit(1);

      if (!stillExists) {
        throw new NotFoundError('Permohonan izin penelitian sudah diproses oleh antrean lain.');
      }

      const [prodi] = await tx
        .select({
          id: units.id,
          code: units.code,
          name: units.name,
          degreeLevel: units.degreeLevel,
          parentId: units.parentId,
          templatePath: units.researchPermitTemplatePath,
          templateName: units.researchPermitTemplateName,
        })
        .from(units)
        .where(eq(units.id, reqRow.unitId))
        .limit(1);

      if (!prodi) {
        throw new NotFoundError('Unit Program Studi tidak ditemukan.');
      }

      const faculty = prodi.parentId
        ? await tx
            .select({
              id: units.id,
              code: units.code,
              name: units.name,
              templatePath: units.researchPermitTemplatePath,
              templateName: units.researchPermitTemplateName,
            })
            .from(units)
            .where(eq(units.id, prodi.parentId))
            .limit(1)
            .then((r) => r[0] ?? null)
        : null;

      const yearRow = reqRow.academicYearId
        ? await tx
            .select({ name: academicYears.name })
            .from(academicYears)
            .where(eq(academicYears.id, reqRow.academicYearId))
            .limit(1)
            .then((r) => r[0] ?? null)
        : null;

      const unitSegment = await resolveResearchPermitUnitSegment(tx, prodi.id);
      const numbering = await generateAtomicOutgoingLetterNumber(tx, {
        unitId: prodi.id,
        unitSegmentCode: unitSegment,
        date: letterDateObj,
      });

      const vars = buildResearchPermitVariables({
        letterNumber: numbering.letterNumber,
        letterDate: letterDateObj,
        requestCode: reqRow.requestCode,
        studentName: reqRow.studentName,
        nim: reqRow.nim,
        prodiName: prodi.name,
        fakultasName: faculty?.name ?? 'Universitas Bina Insan',
        degreeLevel: prodi.degreeLevel ?? 'S1',
        destinationAttention: reqRow.destinationAttention,
        researchLocation: reqRow.researchLocation,
        researchTitle: reqRow.researchTitle,
        academicYearName: yearRow?.name ?? `${letterDateObj.getUTCFullYear()}`,
      });

      const subject = `Izin Penelitian — ${reqRow.studentName} (${reqRow.nim})`;
      const effectiveTpl = resolveEffectiveTemplate(prodi, faculty);

      let originalRelPath: string | null;
      let stampedRelPath: string | null = null;
      let fileName: string | null;
      let finalStatus: OutgoingLetterStatus = requiresWet ? 'waiting_signature' : 'published';
      let usedTemplateSource: 'prodi' | 'fakultas' | 'fallback_pdf' = 'fallback_pdf';

      const now = new Date();
      const [insertedLetter] = await tx
        .insert(outgoingLetters)
        .values({
          unitId: prodi.id,
          academicYearId: reqRow.academicYearId,
          createdBy: params.actorId,
          reviewedBy: params.actorId,
          reviewedAt: now,
          destinationOrganization: reqRow.destinationAttention
            ? `${reqRow.destinationAttention} — ${reqRow.researchLocation}`
            : reqRow.researchLocation,
          subject,
          description: `Judul Penelitian: ${reqRow.researchTitle}\nMahasiswa: ${reqRow.studentName} (NIM: ${reqRow.nim})${reqRow.phone ? `\nKontak: ${reqRow.phone}` : ''}`,
          letterDate: letterDateStr,
          letterNumber: numbering.letterNumber,
          sequenceYear: numbering.sequenceYear,
          sequenceNumber: numbering.sequenceNumber,
          status: finalStatus,
          requiresWetSignature: requiresWet,
          permitRequestCode: reqRow.requestCode,
          permitStudentNim: reqRow.nim,
          isBorang: false,
        })
        .returning({ id: outgoingLetters.id });

      if (!insertedLetter) {
        throw new Error('Gagal membuat catatan surat keluar izin penelitian.');
      }

      const verifyUrl = `${env.WEB_PUBLIC_URL.replace(/\/+$/, '')}/izin-penelitian/status?code=${encodeURIComponent(reqRow.requestCode)}&nim=${encodeURIComponent(reqRow.nim)}`;

      if (effectiveTpl) {
        usedTemplateSource = effectiveTpl.source;
        const tplBuffer = await readStorageFile('private', effectiveTpl.path);
        const renderedDocx = renderDocxTemplate(tplBuffer, vars);

        const docxTarget = buildStandardLetterPath({
          kind: 'outgoing',
          unitCode: prodi.code,
          subject: `izin-penelitian-${reqRow.nim}`,
          extension: 'docx',
          date: letterDateObj,
          suffix: reqRow.requestCode.toLowerCase(),
        });
        await writeStorageFile('private', docxTarget.relativePath, renderedDocx);
        originalRelPath = docxTarget.relativePath;
        fileName = docxTarget.fileName;

        const loStatus = await checkLibreOfficeAvailable();
        if (loStatus.available) {
          const pdfBuf = await convertDocxToPdfWithLibreOffice(renderedDocx);
          const stamped = await stampPdfWithQr({
            pdfBuffer: pdfBuf,
            documentNumber: numbering.letterNumber,
            verifyUrl,
            subtitle: 'Izin Penelitian Resmi UNIVBI',
            position: 'footer',
          });
          const pdfTarget = buildStandardLetterPath({
            kind: 'outgoing',
            unitCode: prodi.code,
            subject: `izin-penelitian-${reqRow.nim}`,
            extension: 'pdf',
            date: letterDateObj,
            suffix: `${reqRow.requestCode.toLowerCase()}-stamped`,
          });
          await writeStorageFile('private', pdfTarget.relativePath, stamped.buffer);
          stampedRelPath = pdfTarget.relativePath;
          fileName = pdfTarget.fileName;
        } else {
          // LibreOffice tidak tersedia: simpan Word terisi agar dapat dicetak/di-TTD basah & diunggah scan PDF
          finalStatus = 'waiting_signature';
        }
      } else {
        // Belum ada template .docx di Prodi maupun Fakultas: terbitkan PDF standar resmi berstempel QR
        const basePdf = await buildFallbackResearchPermitPdf(vars);
        const stamped = await stampPdfWithQr({
          pdfBuffer: basePdf,
          documentNumber: numbering.letterNumber,
          verifyUrl,
          subtitle: 'Izin Penelitian Resmi UNIVBI',
          position: 'footer',
        });
        const pdfTarget = buildStandardLetterPath({
          kind: 'outgoing',
          unitCode: prodi.code,
          subject: `izin-penelitian-${reqRow.nim}`,
          extension: 'pdf',
          date: letterDateObj,
          suffix: `${reqRow.requestCode.toLowerCase()}-stamped`,
        });
        await writeStorageFile('private', pdfTarget.relativePath, stamped.buffer);
        originalRelPath = pdfTarget.relativePath;
        stampedRelPath = pdfTarget.relativePath;
        fileName = pdfTarget.fileName;
      }

      await tx
        .update(outgoingLetters)
        .set({
          originalFilePath: originalRelPath,
          stampedFilePath: stampedRelPath,
          fileName,
          status: finalStatus,
          requiresWetSignature: finalStatus === 'waiting_signature' ? true : requiresWet,
          updatedAt: new Date(),
        })
        .where(eq(outgoingLetters.id, insertedLetter.id));

      // Hapus baris staging setelah sukses dipindahkan ke outgoing_letters
      await tx.delete(researchPermitRequests).where(eq(researchPermitRequests.id, reqRow.id));

      await recordAuditLog({
        logName: 'research_permit',
        event: 'issued',
        description: `Menerbitkan surat izin penelitian ${numbering.letterNumber} (${reqRow.requestCode}) untuk ${reqRow.studentName} (${reqRow.nim})`,
        subjectType: 'outgoing_letter',
        subjectId: insertedLetter.id,
        newValues: {
          requestCode: reqRow.requestCode,
          letterNumber: numbering.letterNumber,
          studentName: reqRow.studentName,
          nim: reqRow.nim,
          status: finalStatus,
          usedTemplateSource,
        },
        context: { causerId: params.actorId },
        executor: tx,
      });

      result = {
        outgoingLetterId: insertedLetter.id,
        letterNumber: numbering.letterNumber,
        requestCode: reqRow.requestCode,
        status: finalStatus,
        usedTemplateSource,
      };
    });

    if (!result) {
      throw new Error('Transaksi penerbitan izin penelitian tidak menghasilkan data.');
    }
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal memproses izin penelitian';
    logger.error({ err, requestId: params.requestId }, 'Pemrosesan izin penelitian gagal');

    // Catat error pada baris staging dan kembalikan ke pending_humas agar Humas dapat mencoba ulang
    await db
      .update(researchPermitRequests)
      .set({
        status: 'pending_humas',
        errorMessage: message.slice(0, 1000),
        updatedAt: new Date(),
      })
      .where(eq(researchPermitRequests.id, params.requestId))
      .catch(() => {
        // noop jika baris sudah dihapus
      });

    throw err;
  }
}
