import crypto from 'node:crypto';
import path from 'node:path';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  academicYears,
  accreditationCriteria,
  borangEvidenceCriterion,
  borangEvidences,
  postCategories,
  posts,
  units,
} from '@dms/db/schema';
import type { BorangSourceType, PublicAssessorPortalQuery } from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { hashPassword, verifyPasswordConstantTime } from '../../core/auth/session.js';
import { cacheClient } from '../../core/cache/cache-client.js';
import { db } from '../../core/db.js';
import {
  getAssessorFingerprintKey,
  getAssessorSessionKey,
} from '../../core/security/crypto-keys.js';
import {
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../core/errors/app-error.js';
import { readStorageFile, type ManagedStorageDisk } from '../../core/files/storage.js';
import { findPublicUnitByCode, updateUnitAssessorPasscodeHash } from './borang.repository.js';

export type AssessorWindowStatus = 'active' | 'disabled' | 'not_started' | 'expired';

export interface AssessorWindowEvaluation {
  allowed: boolean;
  status: AssessorWindowStatus;
  reason: string;
}

export function getJakartaDateIso(now = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Pure function untuk mengevaluasi jendela waktu akses Portal Asesor Publik (WIB / Asia/Jakarta).
 */
export function evaluateAssessorWindow(
  params: {
    isActive: boolean;
    startDate: string | null;
    endDate: string | null;
  },
  todayIso = getJakartaDateIso(),
): AssessorWindowEvaluation {
  if (!params.isActive) {
    return {
      allowed: false,
      status: 'disabled',
      reason: 'Akses Portal Asesor untuk unit ini sedang dinonaktifkan oleh pengelola akreditasi.',
    };
  }
  if (params.startDate && todayIso < params.startDate) {
    return {
      allowed: false,
      status: 'not_started',
      reason: `Portal Asesor baru akan dibuka pada tanggal ${params.startDate}.`,
    };
  }
  if (params.endDate && todayIso > params.endDate) {
    return {
      allowed: false,
      status: 'expired',
      reason: `Masa akses Portal Asesor telah berakhir pada tanggal ${params.endDate}.`,
    };
  }
  return {
    allowed: true,
    status: 'active',
    reason: 'Akses Portal Asesor aktif.',
  };
}

export function getAssessorCookieName(unitId: number): string {
  return `dms_assessor_u_${unitId}`;
}

const PASSCODE_HASH_PREFIX = 'scrypt:';

export function isHashedAssessorPasscode(stored: string): boolean {
  return stored.startsWith(PASSCODE_HASH_PREFIX);
}

/**
 * Meng-hash passcode Portal Asesor dengan scrypt sebelum disimpan di database (Pasal 21).
 */
export async function hashAssessorPasscode(plainPasscode: string): Promise<string> {
  const hashed = await hashPassword(plainPasscode.trim());
  return `${PASSCODE_HASH_PREFIX}${hashed}`;
}

/**
 * Memverifikasi passcode Portal Asesor secara constant-time.
 * Mendukung record lama berbentuk plaintext agar tidak memutus portal aktif sekaligus menandai `needsRehash`.
 */
export async function verifyAssessorPasscode(
  storedPasscode: string,
  candidatePasscode: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  const candidate = candidatePasscode.trim();
  if (isHashedAssessorPasscode(storedPasscode)) {
    const valid = await verifyPasswordConstantTime(
      storedPasscode.slice(PASSCODE_HASH_PREFIX.length),
      candidate,
    );
    return { valid, needsRehash: false };
  }

  const a = Buffer.from(candidate);
  const b = Buffer.from(storedPasscode);
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { valid, needsRehash: valid };
}

function buildPasscodeFingerprint(passcode: string): string {
  return crypto
    .createHmac('sha256', getAssessorFingerprintKey())
    .update(`pass:${passcode}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Membuat token cookie sesi asesor bertanda tangan HMAC (masa berlaku 8 jam).
 * Terikat ke `unitId` dan fingerprint passcode sehingga penggantian passcode otomatis mencabut sesi lama.
 */
export function signAssessorSessionToken(
  unitId: number,
  passcode: string,
  nowMs = Date.now(),
  ttlMs = 8 * 60 * 60 * 1000,
): string {
  const exp = nowMs + ttlMs;
  const fp = buildPasscodeFingerprint(passcode);
  const payload = `${unitId}.${exp}.${fp}`;
  const sig = crypto
    .createHmac('sha256', getAssessorSessionKey())
    .update(`assessor-session:${payload}`)
    .digest('hex');
  return `${payload}.${sig}`;
}

export function verifyAssessorSessionToken(
  token: string | undefined,
  unitId: number,
  currentPasscode: string | null,
  nowMs = Date.now(),
): boolean {
  if (!currentPasscode) return true; // Tidak memakai passcode -> langsung terbuka
  if (!token) return false;

  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [rawUnitId, rawExp, fp, sig] = parts;
  if (!rawUnitId || !rawExp || !fp || !sig) return false;

  if (Number(rawUnitId) !== unitId) return false;
  const exp = Number(rawExp);
  if (!Number.isFinite(exp) || nowMs > exp) return false;

  const expectedFp = buildPasscodeFingerprint(currentPasscode);
  if (fp !== expectedFp) return false;

  const payload = `${rawUnitId}.${rawExp}.${fp}`;
  const expectedSig = crypto
    .createHmac('sha256', getAssessorSessionKey())
    .update(`assessor-session:${payload}`)
    .digest('hex');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function buildPublicMediaPath(relPath: string | null): string | null {
  if (!relPath) return null;
  if (relPath.startsWith('http://') || relPath.startsWith('https://')) return relPath;
  return `/api/v1/public/media/${relPath.replace(/^\/+/, '')}`;
}

async function loadPublicUnitByCode(unitCode: string) {
  const unitRow = await findPublicUnitByCode(unitCode);
  if (!unitRow) {
    throw new NotFoundError(`Unit dengan kode '${unitCode}' tidak ditemukan.`);
  }
  return unitRow;
}

function toSafePublicUnit(unit: Awaited<ReturnType<typeof loadPublicUnitByCode>>) {
  return {
    id: unit.id,
    code: unit.code,
    name: unit.name,
    type: unit.type,
    degreeLevel: unit.degreeLevel,
    accreditationGrade: unit.accreditationGrade,
    accreditationBody: unit.accreditationBody,
    accreditationInstrument: unit.accreditationInstrument,
    accreditationSkNumber: unit.accreditationSkNumber,
    accreditationExpiredDate: unit.accreditationExpiredDate,
    assessorAccessStart: unit.assessorAccessStart,
    assessorAccessEnd: unit.assessorAccessEnd,
    assessorNotes: unit.assessorNotes,
    requiresPasscode: Boolean(unit.assessorPasscode),
  };
}

export async function getAssessorPortalGate(unitCode: string, cookieToken: string | undefined) {
  const unit = await loadPublicUnitByCode(unitCode);
  const windowEval = evaluateAssessorWindow({
    isActive: unit.isAssessorAccessActive,
    startDate: unit.assessorAccessStart,
    endDate: unit.assessorAccessEnd,
  });

  if (!windowEval.allowed) {
    throw new ForbiddenError(windowEval.reason, {
      portalLocked: true,
      windowStatus: windowEval.status,
      unit: toSafePublicUnit(unit),
    });
  }

  const unlocked = verifyAssessorSessionToken(cookieToken, unit.id, unit.assessorPasscode);
  return {
    unlocked,
    unit: toSafePublicUnit(unit),
  };
}

export async function unlockAssessorPortal(
  unitCode: string,
  passcode: string,
  meta: ClientMeta,
): Promise<{ cookieName: string; token: string; unit: ReturnType<typeof toSafePublicUnit> }> {
  const unit = await loadPublicUnitByCode(unitCode);
  const windowEval = evaluateAssessorWindow({
    isActive: unit.isAssessorAccessActive,
    startDate: unit.assessorAccessStart,
    endDate: unit.assessorAccessEnd,
  });

  if (!windowEval.allowed) {
    throw new ForbiddenError(windowEval.reason, {
      portalLocked: true,
      windowStatus: windowEval.status,
    });
  }

  // Rate limit anti brute-force passcode: 10 percobaan per 5 menit per IP + unit
  const rlKey = `assessor-unlock:${unit.id}:${meta.ipAddress ?? 'unknown'}`;
  const attempts = await cacheClient.incrWithTtl(rlKey, 300);
  if (attempts > 10) {
    throw new TooManyRequestsError(
      'Terlalu banyak percobaan passcode. Mohon tunggu 5 menit sebelum mencoba lagi.',
    );
  }

  let effectivePasscodeRecord = unit.assessorPasscode ?? '';
  if (unit.assessorPasscode) {
    const check = await verifyAssessorPasscode(unit.assessorPasscode, passcode);
    if (!check.valid) {
      throw new UnauthorizedError('Passcode akses asesor tidak sesuai.');
    }
    if (check.needsRehash) {
      const upgradedHash = await hashAssessorPasscode(passcode);
      await updateUnitAssessorPasscodeHash(unit.id, upgradedHash);
      effectivePasscodeRecord = upgradedHash;
    }
  }

  const token = signAssessorSessionToken(unit.id, effectivePasscodeRecord);

  await recordAuditLog({
    logName: 'assessor_portal',
    event: 'portal_unlocked',
    description: `Asesor membuka portal akreditasi unit ${unit.code}`,
    subjectType: 'unit',
    subjectId: unit.id,
    context: { ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return {
    cookieName: getAssessorCookieName(unit.id),
    token,
    unit: toSafePublicUnit(unit),
  };
}

export async function getPublicAssessorDossier(
  unitCode: string,
  query: PublicAssessorPortalQuery,
  cookieToken: string | undefined,
) {
  const unit = await loadPublicUnitByCode(unitCode);
  const windowEval = evaluateAssessorWindow({
    isActive: unit.isAssessorAccessActive,
    startDate: unit.assessorAccessStart,
    endDate: unit.assessorAccessEnd,
  });

  if (!windowEval.allowed) {
    throw new ForbiddenError(windowEval.reason, {
      portalLocked: true,
      windowStatus: windowEval.status,
    });
  }

  if (!verifyAssessorSessionToken(cookieToken, unit.id, unit.assessorPasscode)) {
    throw new UnauthorizedError('Verifikasi passcode diperlukan untuk membuka berkas borang.');
  }

  const conditions: SQL[] = [
    eq(borangEvidences.unitId, unit.id),
    eq(borangEvidences.isEligible, true),
  ];

  if (query.academicYearId) {
    conditions.push(eq(borangEvidences.academicYearId, query.academicYearId));
  }
  if (query.sourceType) {
    conditions.push(eq(borangEvidences.sourceType, query.sourceType));
  }
  if (query.criterionId) {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM borang_evidence_criterion bec
        WHERE bec.borang_evidence_id = ${borangEvidences.id}
          AND bec.accreditation_criterion_id = ${query.criterionId}
      )`,
    );
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(borangEvidences.title, pattern),
        ilike(borangEvidences.referenceNumber, pattern),
        ilike(borangEvidences.description, pattern),
        ilike(borangEvidences.categoryLabel, pattern),
      ) as SQL,
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows, criteriaSummary, yearsRows, borangPostRows] = await Promise.all([
    db.select({ total: count() }).from(borangEvidences).where(whereClause),
    db
      .select({
        id: borangEvidences.id,
        uuid: borangEvidences.uuid,
        sourceType: borangEvidences.sourceType,
        referenceNumber: borangEvidences.referenceNumber,
        title: borangEvidences.title,
        description: borangEvidences.description,
        categoryLabel: borangEvidences.categoryLabel,
        originOrDestination: borangEvidences.originOrDestination,
        issuedDate: borangEvidences.issuedDate,
        expiredDate: borangEvidences.expiredDate,
        fileExtension: borangEvidences.fileExtension,
        fileSize: borangEvidences.fileSize,
        isStamped: borangEvidences.isStamped,
        viewsCount: borangEvidences.viewsCount,
        downloadsCount: borangEvidences.downloadsCount,
        academicYearName: academicYears.name,
      })
      .from(borangEvidences)
      .leftJoin(academicYears, eq(borangEvidences.academicYearId, academicYears.id))
      .where(whereClause)
      .orderBy(desc(borangEvidences.issuedDate), asc(borangEvidences.title))
      .limit(query.limit)
      .offset(offset),
    db
      .select({
        id: accreditationCriteria.id,
        code: accreditationCriteria.code,
        name: accreditationCriteria.name,
        instrumentSource: accreditationCriteria.instrumentSource,
        evidenceCount: count(borangEvidences.id),
      })
      .from(accreditationCriteria)
      .leftJoin(
        borangEvidenceCriterion,
        eq(borangEvidenceCriterion.accreditationCriterionId, accreditationCriteria.id),
      )
      .leftJoin(
        borangEvidences,
        and(
          eq(borangEvidences.id, borangEvidenceCriterion.borangEvidenceId),
          eq(borangEvidences.unitId, unit.id),
          eq(borangEvidences.isEligible, true),
        ),
      )
      .where(
        unit.accreditationInstrument
          ? and(
              eq(accreditationCriteria.isActive, true),
              eq(accreditationCriteria.instrumentSource, unit.accreditationInstrument),
            )
          : eq(accreditationCriteria.isActive, true),
      )
      .groupBy(accreditationCriteria.id)
      .orderBy(asc(accreditationCriteria.orderIndex), asc(accreditationCriteria.code)),
    db
      .select({ id: academicYears.id, name: academicYears.name })
      .from(academicYears)
      .orderBy(desc(academicYears.id)),
    db
      .select({
        id: posts.id,
        title: posts.title,
        slug: posts.slug,
        excerpt: posts.excerpt,
        thumbnailUrl: posts.thumbnailUrl,
        eventDate: posts.eventDate,
        eventLocation: posts.eventLocation,
        publishedAt: posts.publishedAt,
        photosCount: posts.photosCount,
        viewsCount: posts.viewsCount,
        categoryName: postCategories.name,
        categorySlug: postCategories.slug,
        academicYearId: posts.academicYearId,
        academicYearName: academicYears.name,
      })
      .from(posts)
      .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
      .leftJoin(academicYears, eq(posts.academicYearId, academicYears.id))
      .where(
        and(
          eq(posts.unitId, unit.id),
          eq(posts.isBorang, true),
          eq(posts.status, 'published'),
          isNull(posts.deletedAt),
        ),
      )
      .orderBy(desc(posts.eventDate), desc(posts.publishedAt), desc(posts.id))
      .limit(100),
  ]);

  const evidenceIds = rows.map((r) => r.id);
  const critMap = new Map<number, Array<{ id: number; code: string; name: string }>>();
  if (evidenceIds.length > 0) {
    const pivRows = await db
      .select({
        borangEvidenceId: borangEvidenceCriterion.borangEvidenceId,
        criterionId: accreditationCriteria.id,
        code: accreditationCriteria.code,
        name: accreditationCriteria.name,
      })
      .from(borangEvidenceCriterion)
      .innerJoin(
        accreditationCriteria,
        eq(borangEvidenceCriterion.accreditationCriterionId, accreditationCriteria.id),
      )
      .where(inArray(borangEvidenceCriterion.borangEvidenceId, evidenceIds));

    for (const p of pivRows) {
      const list = critMap.get(p.borangEvidenceId) ?? [];
      list.push({ id: p.criterionId, code: p.code, name: p.name });
      critMap.set(p.borangEvidenceId, list);
    }
  }

  const total = Number(countRow[0]?.total ?? 0);

  return {
    unit: toSafePublicUnit(unit),
    criteriaSummary: criteriaSummary.map((c) => ({
      ...c,
      evidenceCount: Number(c.evidenceCount),
    })),
    academicYears: yearsRows,
    items: rows.map((r) => ({
      ...r,
      sourceType: r.sourceType as BorangSourceType,
      criteria: critMap.get(r.id) ?? [],
    })),
    borangPosts: borangPostRows.map((p) => ({
      ...p,
      thumbnailUrl: buildPublicMediaPath(p.thumbnailUrl),
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

async function loadAndVerifyPublicEvidence(
  uuid: string,
  cookieGetter: (cookieName: string) => string | undefined,
) {
  const [row] = await db
    .select({
      evidence: borangEvidences,
      unit: {
        id: units.id,
        code: units.code,
        name: units.name,
        degreeLevel: units.degreeLevel,
        accreditationInstrument: units.accreditationInstrument,
        isAssessorAccessActive: units.isAssessorAccessActive,
        assessorAccessStart: units.assessorAccessStart,
        assessorAccessEnd: units.assessorAccessEnd,
        assessorPasscode: units.assessorPasscode,
      },
      academicYearName: academicYears.name,
    })
    .from(borangEvidences)
    .innerJoin(units, eq(borangEvidences.unitId, units.id))
    .leftJoin(academicYears, eq(borangEvidences.academicYearId, academicYears.id))
    .where(and(eq(borangEvidences.uuid, uuid), eq(borangEvidences.isEligible, true)))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Bukti borang akreditasi tidak ditemukan atau belum dipublikasikan.');
  }

  const windowEval = evaluateAssessorWindow({
    isActive: row.unit.isAssessorAccessActive,
    startDate: row.unit.assessorAccessStart,
    endDate: row.unit.assessorAccessEnd,
  });

  if (!windowEval.allowed) {
    throw new ForbiddenError(windowEval.reason, {
      portalLocked: true,
      windowStatus: windowEval.status,
      unitCode: row.unit.code,
    });
  }

  const token = cookieGetter(getAssessorCookieName(row.unit.id));
  if (!verifyAssessorSessionToken(token, row.unit.id, row.unit.assessorPasscode)) {
    throw new UnauthorizedError('Verifikasi passcode unit diperlukan untuk melihat bukti ini.', {
      unitCode: row.unit.code,
      requiresPasscode: true,
    });
  }

  return row;
}

export async function getPublicEvidenceDetail(
  uuid: string,
  cookieGetter: (cookieName: string) => string | undefined,
) {
  const row = await loadAndVerifyPublicEvidence(uuid, cookieGetter);

  await db
    .update(borangEvidences)
    .set({ viewsCount: sql`${borangEvidences.viewsCount} + 1` })
    .where(eq(borangEvidences.id, row.evidence.id));

  const criteriaRows = await db
    .select({
      id: accreditationCriteria.id,
      code: accreditationCriteria.code,
      name: accreditationCriteria.name,
      instrumentSource: accreditationCriteria.instrumentSource,
      indicatorCode: borangEvidenceCriterion.indicatorCode,
      note: borangEvidenceCriterion.note,
    })
    .from(borangEvidenceCriterion)
    .innerJoin(
      accreditationCriteria,
      eq(borangEvidenceCriterion.accreditationCriterionId, accreditationCriteria.id),
    )
    .where(eq(borangEvidenceCriterion.borangEvidenceId, row.evidence.id))
    .orderBy(asc(borangEvidenceCriterion.orderIndex));

  return {
    uuid: row.evidence.uuid,
    sourceType: row.evidence.sourceType as BorangSourceType,
    referenceNumber: row.evidence.referenceNumber,
    title: row.evidence.title,
    description: row.evidence.description,
    categoryLabel: row.evidence.categoryLabel,
    originOrDestination: row.evidence.originOrDestination,
    issuedDate: row.evidence.issuedDate,
    hasExpiry: row.evidence.hasExpiry,
    expiredDate: row.evidence.expiredDate,
    signerName: row.evidence.signerName,
    signerPosition: row.evidence.signerPosition,
    fileExtension: row.evidence.fileExtension,
    fileSize: row.evidence.fileSize,
    isStamped: row.evidence.isStamped,
    viewsCount: Number(row.evidence.viewsCount) + 1,
    downloadsCount: Number(row.evidence.downloadsCount),
    academicYearName: row.academicYearName,
    unit: {
      code: row.unit.code,
      name: row.unit.name,
      degreeLevel: row.unit.degreeLevel,
      accreditationInstrument: row.unit.accreditationInstrument,
    },
    criteria: criteriaRows,
  };
}

export async function streamOrDownloadPublicEvidence(
  uuid: string,
  mode: 'stream' | 'download',
  cookieGetter: (cookieName: string) => string | undefined,
  meta: ClientMeta,
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  const row = await loadAndVerifyPublicEvidence(uuid, cookieGetter);
  if (!row.evidence.filePath) {
    throw new NotFoundError('Berkas bukti borang belum tersedia.');
  }

  const disk = (row.evidence.fileDisk === 'public' ? 'public' : 'private') as ManagedStorageDisk;
  const buffer = await readStorageFile(disk, row.evidence.filePath);

  const ext = (
    row.evidence.fileExtension ?? path.extname(row.evidence.filePath).replace(/^\./, '')
  ).toLowerCase();
  const mimeType =
    ext === 'pdf'
      ? 'application/pdf'
      : ext === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : ext === 'doc'
          ? 'application/msword'
          : 'application/octet-stream';

  if (mode === 'download') {
    await db
      .update(borangEvidences)
      .set({ downloadsCount: sql`${borangEvidences.downloadsCount} + 1` })
      .where(eq(borangEvidences.id, row.evidence.id));

    await recordAuditLog({
      logName: 'assessor_portal',
      event: 'evidence_downloaded',
      description: `Asesor mengunduh bukti borang '${row.evidence.title}' (${row.unit.code})`,
      subjectType: 'borang_evidence',
      subjectId: row.evidence.id,
      context: { ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    });
  }

  return {
    buffer,
    mimeType,
    fileName: path.basename(row.evidence.filePath),
  };
}
