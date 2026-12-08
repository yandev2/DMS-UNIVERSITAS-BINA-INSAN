import { and, eq, max, sql } from 'drizzle-orm';
import type { Database } from '@dms/db';
import {
  documents,
  incomingLetters,
  outgoingLetters,
  researchPermitRequests,
  units,
} from '@dms/db/schema';
import { toRomanMonth } from '@dms/shared';

export interface NumberFormatParams {
  sequenceNumber: number;
  unitCode: string;
  categoryCode: string;
  date: Date;
}

export const DEFAULT_NUMBER_FORMAT = '{seq}/UNIVBI.{unit}/{cat}/{roman_month}/{year}';

/**
 * Memformat nomor dokumen/surat berdasarkan token:
 * `{seq}` (3 digit), `{seq:N}` (N digit), `{unit}`, `{cat}`, `{roman_month}`, `{month}`, `{year}`.
 */
export function formatDocumentNumber(template: string, params: NumberFormatParams): string {
  const year = String(params.date.getFullYear());
  const monthNum = params.date.getMonth() + 1;
  const month = String(monthNum).padStart(2, '0');
  const romanMonth = toRomanMonth(monthNum);

  return template
    .replace(/\{seq(?::(\d+))?\}/g, (_match, padRaw?: string) => {
      const padWidth = padRaw ? Math.max(1, Math.min(10, Number(padRaw))) : 3;
      return String(params.sequenceNumber).padStart(padWidth, '0');
    })
    .replace(/\{unit\}/g, params.unitCode)
    .replace(/\{cat\}/g, params.categoryCode)
    .replace(/\{roman_month\}/g, romanMonth)
    .replace(/\{month\}/g, month)
    .replace(/\{year\}/g, year);
}

type TxExecutor = Pick<Database, 'select' | 'execute'>;

/**
 * Mengambil advisory lock level transaksi PostgreSQL + row lock `SELECT ... FOR UPDATE` pada `units`
 * untuk menjamin penomoran 100% atomik bebas race-condition (bekerja dengan atau tanpa Redis).
 */
async function acquireSequenceLock(
  tx: TxExecutor,
  lockKey: string,
  unitId?: number,
): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
  if (unitId !== undefined) {
    await tx.execute(sql`SELECT id FROM units WHERE id = ${unitId} FOR UPDATE`);
  }
}

export async function generateAtomicDocumentNumber(
  tx: TxExecutor,
  params: {
    unitId: number;
    unitCode: string;
    documentCategoryId: number;
    categoryCode: string;
    numberFormat?: string;
    date?: Date;
  },
): Promise<{ documentNumber: string; sequenceYear: number; sequenceNumber: number }> {
  const date = params.date ?? new Date();
  const sequenceYear = date.getFullYear();
  const format = params.numberFormat || DEFAULT_NUMBER_FORMAT;

  await acquireSequenceLock(
    tx,
    `doc-seq:${params.unitId}:${params.documentCategoryId}:${sequenceYear}`,
    params.unitId,
  );

  // Hitung sequence tertinggi TERMASUK baris soft-deleted (`withTrashed`) agar nomor tidak pernah dipakai ulang
  const [maxRow] = await tx
    .select({ maxSeq: max(documents.sequenceNumber) })
    .from(documents)
    .where(
      and(
        eq(documents.unitId, params.unitId),
        eq(documents.documentCategoryId, params.documentCategoryId),
        eq(documents.sequenceYear, sequenceYear),
      ),
    );

  let nextSeq = (maxRow?.maxSeq ?? 0) + 1;

  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = formatDocumentNumber(format, {
      sequenceNumber: nextSeq,
      unitCode: params.unitCode,
      categoryCode: params.categoryCode,
      date,
    });

    const [exists] = await tx
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.documentNumber, candidate))
      .limit(1);

    if (!exists) {
      return { documentNumber: candidate, sequenceYear, sequenceNumber: nextSeq };
    }
    nextSeq++;
  }

  throw new Error('Gagal menerbitkan nomor dokumen unik setelah 100 percobaan.');
}

export async function generateAtomicIncomingAgendaNumber(
  tx: TxExecutor,
  params: {
    unitId: number;
    unitCode: string;
    date?: Date;
  },
): Promise<{ agendaNumber: string; sequenceYear: number; sequenceNumber: number }> {
  const date = params.date ?? new Date();
  const sequenceYear = date.getFullYear();

  await acquireSequenceLock(tx, `incoming-seq:${params.unitId}:${sequenceYear}`, params.unitId);

  const [maxRow] = await tx
    .select({ maxSeq: max(incomingLetters.sequenceNumber) })
    .from(incomingLetters)
    .where(
      and(
        eq(incomingLetters.unitId, params.unitId),
        eq(incomingLetters.sequenceYear, sequenceYear),
      ),
    );

  let nextSeq = (maxRow?.maxSeq ?? 0) + 1;

  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = formatDocumentNumber(DEFAULT_NUMBER_FORMAT, {
      sequenceNumber: nextSeq,
      unitCode: params.unitCode,
      categoryCode: 'SM',
      date,
    });

    const [exists] = await tx
      .select({ id: incomingLetters.id })
      .from(incomingLetters)
      .where(eq(incomingLetters.agendaNumber, candidate))
      .limit(1);

    if (!exists) {
      return { agendaNumber: candidate, sequenceYear, sequenceNumber: nextSeq };
    }
    nextSeq++;
  }

  throw new Error('Gagal menerbitkan nomor agenda surat masuk unik.');
}

export async function generateAtomicOutgoingLetterNumber(
  tx: TxExecutor,
  params: {
    unitId: number;
    unitSegmentCode: string; // Misal "FIT" atau "FIT/TI" khusus izin penelitian
    date?: Date;
  },
): Promise<{ letterNumber: string; sequenceYear: number; sequenceNumber: number }> {
  const date = params.date ?? new Date();
  const sequenceYear = date.getFullYear();

  await acquireSequenceLock(tx, `outgoing-seq:${params.unitId}:${sequenceYear}`, params.unitId);

  const [maxRow] = await tx
    .select({ maxSeq: max(outgoingLetters.sequenceNumber) })
    .from(outgoingLetters)
    .where(
      and(
        eq(outgoingLetters.unitId, params.unitId),
        eq(outgoingLetters.sequenceYear, sequenceYear),
      ),
    );

  let nextSeq = (maxRow?.maxSeq ?? 0) + 1;

  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = formatDocumentNumber(DEFAULT_NUMBER_FORMAT, {
      sequenceNumber: nextSeq,
      unitCode: params.unitSegmentCode,
      categoryCode: 'SKL',
      date,
    });

    const [exists] = await tx
      .select({ id: outgoingLetters.id })
      .from(outgoingLetters)
      .where(eq(outgoingLetters.letterNumber, candidate))
      .limit(1);

    if (!exists) {
      return { letterNumber: candidate, sequenceYear, sequenceNumber: nextSeq };
    }
    nextSeq++;
  }

  throw new Error('Gagal menerbitkan nomor surat keluar unik.');
}

/**
 * Menerbitkan kode permohonan Izin Penelitian Mahasiswa `IP-YYYYMM-XXXX`
 * yang dijamin unik lintas tabel `research_permit_requests` DAN `outgoing_letters.permit_request_code`.
 */
export async function generateAtomicResearchPermitCode(
  tx: TxExecutor,
  date: Date = new Date(),
): Promise<string> {
  const ym = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `IP-${ym}-`;

  await acquireSequenceLock(tx, `research-permit-code:${ym}`);

  for (let seq = 1; seq <= 9999; seq++) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const [[inReq], [inOut]] = await Promise.all([
      tx
        .select({ id: researchPermitRequests.id })
        .from(researchPermitRequests)
        .where(eq(researchPermitRequests.requestCode, candidate))
        .limit(1),
      tx
        .select({ id: outgoingLetters.id })
        .from(outgoingLetters)
        .where(eq(outgoingLetters.permitRequestCode, candidate))
        .limit(1),
    ]);

    if (!inReq && !inOut) {
      return candidate;
    }
  }

  throw new Error('Kuota kode permohonan izin penelitian bulan ini penuh.');
}

/**
 * Memastikan segmen unit ganda `{KODE_FAKULTAS}/{KODE_PRODI}` untuk surat izin penelitian.
 */
export async function resolveResearchPermitUnitSegment(
  tx: TxExecutor,
  unitId: number,
): Promise<string> {
  const [unit] = await tx
    .select({ code: units.code, type: units.type, parentId: units.parentId })
    .from(units)
    .where(eq(units.id, unitId))
    .limit(1);

  if (!unit) return 'UNIVBI';
  if (unit.type === 'prodi' && unit.parentId) {
    const [parent] = await tx
      .select({ code: units.code })
      .from(units)
      .where(eq(units.id, unit.parentId))
      .limit(1);
    if (parent) {
      return `${parent.code}/${unit.code}`;
    }
  }
  return unit.code;
}
