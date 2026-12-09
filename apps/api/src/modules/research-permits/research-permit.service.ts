import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  academicYears,
  outgoingLetters,
  researchPermitRequests,
  units,
  users,
} from '@dms/db/schema';
import {
  RESEARCH_PERMIT_DEDUP_SECONDS,
  RESEARCH_PERMIT_DELETE_PERMISSIONS,
  RESEARCH_PERMIT_MANAGE_PERMISSIONS,
  RESEARCH_PERMIT_RATE_LIMIT_PER_MINUTE,
  RESEARCH_PERMIT_VIEW_PERMISSIONS,
  type BulkIssueResearchPermitInput,
  type IssueResearchPermitInput,
  type OutgoingLetterStatus,
  type ResearchPermitListQuery,
  type ResearchPermitStatus,
  type SubmitPublicResearchPermitInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { cacheClient } from '../../core/cache/cache-client.js';
import { db } from '../../core/db.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
} from '../../core/errors/app-error.js';
import { sanitizeCodeSegment } from '../../core/files/document-naming.js';
import { validateWordBuffer } from '../../core/files/file-validator.js';
import { deleteStorageFile, readStorageFile, writeStorageFile } from '../../core/files/storage.js';
import { generateAtomicResearchPermitCode } from '../../core/numbering/document-numbering.js';
import { hasAnyPermission, type AuthUserContext } from '../../core/policy/access-policy.js';
import { dispatchResearchPermitJob } from '../../core/queue/research-permit-queue.js';
import { resolveEffectiveTemplate } from './research-permit.processor.js';
import { findResearchPermitById } from './research-permit.repository.js';

export interface PublicProdiOption {
  id: number;
  code: string;
  name: string;
  degreeLevel: string | null;
  facultyCode: string | null;
  facultyName: string | null;
}

export interface PublicTrackResult {
  requestCode: string;
  studentName: string;
  nim: string;
  prodiName: string;
  prodiCode: string;
  researchLocation: string;
  researchTitle: string;
  stage: 'pending_humas' | 'queued' | 'rejected' | 'waiting_signature' | 'published';
  stageLabel: string;
  letterNumber: string | null;
  letterDate: string | null;
  rejectionReason: string | null;
  canDownloadPdf: boolean;
  submittedAt: Date;
  updatedAt: Date;
}

export interface ResearchPermitAdminItem {
  id: number;
  uuid: string;
  requestCode: string;
  studentName: string;
  nim: string;
  phone: string | null;
  unitId: number;
  unitCode: string;
  unitName: string;
  facultyName: string | null;
  destinationAttention: string | null;
  researchLocation: string;
  researchTitle: string;
  status: ResearchPermitStatus;
  rejectionReason: string | null;
  errorMessage: string | null;
  adminNotes: string | null;
  templateSource: 'prodi' | 'fakultas' | 'fallback_pdf';
  processedByName: string | null;
  processedAt: Date | null;
  createdAt: Date;
}

export interface UnitTemplateInfo {
  id: number;
  code: string;
  name: string;
  type: string;
  degreeLevel: string | null;
  parentId: number | null;
  parentCode: string | null;
  parentName: string | null;
  ownTemplateName: string | null;
  hasOwnTemplate: boolean;
  effectiveSource: 'prodi' | 'fakultas' | 'fallback_pdf';
  effectiveTemplateName: string | null;
}

function assertCanViewResearchPermits(actor: AuthUserContext): void {
  if (!hasAnyPermission(actor, RESEARCH_PERMIT_VIEW_PERMISSIONS)) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk melihat data izin penelitian.');
  }
}

function assertCanManageResearchPermits(actor: AuthUserContext): void {
  if (!hasAnyPermission(actor, RESEARCH_PERMIT_MANAGE_PERMISSIONS)) {
    throw new ForbiddenError(
      'Anda tidak memiliki izin untuk memproses atau mengelola izin penelitian.',
    );
  }
}

function assertCanDeleteResearchPermits(actor: AuthUserContext): void {
  if (!hasAnyPermission(actor, RESEARCH_PERMIT_DELETE_PERMISSIONS)) {
    throw new ForbiddenError(
      'Anda tidak memiliki izin untuk menghapus permohonan izin penelitian.',
    );
  }
}

export async function listPublicProdiOptions(): Promise<PublicProdiOption[]> {
  const rows = await db
    .select({
      id: units.id,
      code: units.code,
      name: units.name,
      type: units.type,
      degreeLevel: units.degreeLevel,
      parentId: units.parentId,
    })
    .from(units)
    .where(and(eq(units.isActive, true), isNull(units.deletedAt)))
    .orderBy(asc(units.materializedPath), asc(units.name));

  const unitById = new Map(rows.map((u) => [u.id, u]));

  return rows
    .filter((u) => u.type === 'prodi')
    .map((u) => {
      const parent = u.parentId ? unitById.get(u.parentId) : null;
      return {
        id: u.id,
        code: u.code,
        name: u.name,
        degreeLevel: u.degreeLevel,
        facultyCode: parent?.code ?? null,
        facultyName: parent?.name ?? null,
      };
    });
}

export async function submitPublicResearchPermit(
  input: SubmitPublicResearchPermitInput,
  meta: ClientMeta,
): Promise<{ requestCode: string; status: ResearchPermitStatus; message: string }> {
  // 1. Honeypot anti-bot
  if (input.website && input.website.trim().length > 0) {
    throw new BadRequestError('Permintaan ditolak oleh validasi anti-bot.');
  }

  // 2. Rate-limit 15 req/menit per IP
  const ipKey = `rp-ratelimit:${meta.ipAddress ?? 'unknown'}`;
  const reqCount = await cacheClient.incrWithTtl(ipKey, 60);
  if (reqCount > RESEARCH_PERMIT_RATE_LIMIT_PER_MINUTE) {
    throw new TooManyRequestsError(
      `Terlalu banyak pengajuan dari alamat IP ini (maksimal ${RESEARCH_PERMIT_RATE_LIMIT_PER_MINUTE} per menit). Silakan coba lagi sebentar.`,
    );
  }

  // 3. Dedup lock 5 menit per (NIM + Prodi)
  const normalizedNim = input.nim.trim().toUpperCase();
  const dedupKey = `rp-dedup:${normalizedNim}:${input.unitId}`;
  const existingLock = await cacheClient.get(dedupKey);
  if (existingLock) {
    throw new ConflictError(
      `Permohonan untuk NIM ${normalizedNim} baru saja dikirim (kode ${existingLock}). Mohon tunggu 5 menit sebelum mengajukan lagi.`,
    );
  }

  const [prodi] = await db
    .select({ id: units.id, code: units.code, name: units.name, type: units.type })
    .from(units)
    .where(and(eq(units.id, input.unitId), eq(units.isActive, true), isNull(units.deletedAt)))
    .limit(1);

  if (!prodi || prodi.type !== 'prodi') {
    throw new BadRequestError('Program Studi yang dipilih tidak valid atau tidak aktif.');
  }

  // 4. Validasi antrean aktif: tolak jika NIM + Prodi masih menunggu peninjauan Humas atau sedang di antrean penomoran
  const [activePermit] = await db
    .select({
      requestCode: researchPermitRequests.requestCode,
      status: researchPermitRequests.status,
    })
    .from(researchPermitRequests)
    .where(
      and(
        eq(researchPermitRequests.unitId, prodi.id),
        sql`UPPER(TRIM(${researchPermitRequests.nim})) = ${normalizedNim}`,
        inArray(researchPermitRequests.status, ['pending_humas', 'queued']),
      ),
    )
    .limit(1);

  if (activePermit) {
    const statusLabel =
      activePermit.status === 'queued'
        ? 'sedang berada dalam antrean penomoran'
        : 'masih menunggu peninjauan Humas';
    throw new ConflictError(
      `Permohonan untuk NIM ${normalizedNim} pada ${prodi.name} (kode ${activePermit.requestCode}) ${statusLabel}. Mohon tunggu hingga proses selesai sebelum mengajukan kembali.`,
    );
  }

  const [activeYear] = await db
    .select({ id: academicYears.id })
    .from(academicYears)
    .where(eq(academicYears.isActive, true))
    .limit(1);

  let generatedCode = '';
  let createdId = 0;

  await db.transaction(async (tx) => {
    generatedCode = await generateAtomicResearchPermitCode(tx, new Date());

    const [inserted] = await tx
      .insert(researchPermitRequests)
      .values({
        requestCode: generatedCode,
        studentName: input.studentName.trim(),
        nim: normalizedNim,
        phone: input.phone?.trim() || null,
        unitId: prodi.id,
        academicYearId: activeYear?.id ?? null,
        destinationAttention: input.destinationAttention?.trim() || null,
        researchLocation: input.researchLocation.trim(),
        researchTitle: input.researchTitle.trim(),
        status: 'pending_humas',
      })
      .returning({ id: researchPermitRequests.id });

    if (!inserted) {
      throw new Error('Gagal menyimpan permohonan izin penelitian.');
    }
    createdId = inserted.id;
  });

  await cacheClient.set(dedupKey, generatedCode, RESEARCH_PERMIT_DEDUP_SECONDS);

  await recordAuditLog({
    logName: 'research_permit',
    event: 'submitted_public',
    description: `Mahasiswa ${input.studentName} (${normalizedNim}) mengajukan izin penelitian ${generatedCode}`,
    subjectType: 'research_permit_request',
    subjectId: createdId,
    newValues: {
      requestCode: generatedCode,
      nim: normalizedNim,
      unitCode: prodi.code,
      researchLocation: input.researchLocation,
    },
    context: {
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return {
    requestCode: generatedCode,
    status: 'pending_humas',
    message:
      'Permohonan izin penelitian berhasil diterima. Simpan kode permohonan Anda untuk memantau status penerbitan.',
  };
}

export async function trackPublicResearchPermit(
  rawCode: string,
  rawNim: string,
): Promise<PublicTrackResult> {
  const code = rawCode.trim().toUpperCase();
  const nim = rawNim.trim().toUpperCase();

  // 1. Cek terlebih dahulu di outgoing_letters (sudah diterbitkan)
  const [issued] = await db
    .select({
      permitRequestCode: outgoingLetters.permitRequestCode,
      permitStudentNim: outgoingLetters.permitStudentNim,
      subject: outgoingLetters.subject,
      destinationOrganization: outgoingLetters.destinationOrganization,
      description: outgoingLetters.description,
      letterNumber: outgoingLetters.letterNumber,
      letterDate: outgoingLetters.letterDate,
      status: outgoingLetters.status,
      stampedFilePath: outgoingLetters.stampedFilePath,
      originalFilePath: outgoingLetters.originalFilePath,
      unitName: units.name,
      unitCode: units.code,
      createdAt: outgoingLetters.createdAt,
      updatedAt: outgoingLetters.updatedAt,
    })
    .from(outgoingLetters)
    .innerJoin(units, eq(outgoingLetters.unitId, units.id))
    .where(
      and(
        eq(outgoingLetters.permitRequestCode, code),
        ilike(outgoingLetters.permitStudentNim, nim),
        isNull(outgoingLetters.deletedAt),
      ),
    )
    .limit(1);

  if (issued) {
    const outStatus = issued.status as OutgoingLetterStatus;
    const isPublished = outStatus === 'published';
    const hasPdf = Boolean(
      issued.stampedFilePath?.toLowerCase().endsWith('.pdf') ||
      issued.originalFilePath?.toLowerCase().endsWith('.pdf'),
    );
    const titleLine =
      issued.description?.split('\n')[0]?.replace(/^Judul Penelitian:\s*/i, '') ?? issued.subject;
    const studentNameMatch = issued.subject
      .replace(/^Izin Penelitian\s*[—-]\s*/i, '')
      .split(' (')[0];

    return {
      requestCode: issued.permitRequestCode ?? code,
      studentName: studentNameMatch || '-',
      nim: issued.permitStudentNim ?? nim,
      prodiName: issued.unitName,
      prodiCode: issued.unitCode,
      researchLocation: issued.destinationOrganization,
      researchTitle: titleLine,
      stage: isPublished ? 'published' : 'waiting_signature',
      stageLabel: isPublished
        ? 'Terbit Resmi — Siap Diunduh'
        : 'Nomor Surat Terbit — Menunggu TTD Basah Pimpinan',
      letterNumber: issued.letterNumber,
      letterDate: issued.letterDate,
      rejectionReason: null,
      canDownloadPdf: isPublished && hasPdf,
      submittedAt: issued.createdAt,
      updatedAt: issued.updatedAt,
    };
  }

  // 2. Cek di tabel staging research_permit_requests
  const [reqRow] = await db
    .select({
      requestCode: researchPermitRequests.requestCode,
      studentName: researchPermitRequests.studentName,
      nim: researchPermitRequests.nim,
      researchLocation: researchPermitRequests.researchLocation,
      researchTitle: researchPermitRequests.researchTitle,
      status: researchPermitRequests.status,
      rejectionReason: researchPermitRequests.rejectionReason,
      unitName: units.name,
      unitCode: units.code,
      createdAt: researchPermitRequests.createdAt,
      updatedAt: researchPermitRequests.updatedAt,
    })
    .from(researchPermitRequests)
    .innerJoin(units, eq(researchPermitRequests.unitId, units.id))
    .where(
      and(eq(researchPermitRequests.requestCode, code), ilike(researchPermitRequests.nim, nim)),
    )
    .limit(1);

  if (!reqRow) {
    throw new NotFoundError(
      'Data permohonan tidak ditemukan. Pastikan Kode Permohonan dan NIM sudah sesuai.',
    );
  }

  const st = reqRow.status as ResearchPermitStatus;
  const stageLabel =
    st === 'queued'
      ? 'Sedang Diproses / Antrean Penerbitan'
      : st === 'rejected'
        ? 'Permohonan Ditolak'
        : 'Menunggu Verifikasi Humas & Persuratan';

  return {
    requestCode: reqRow.requestCode,
    studentName: reqRow.studentName,
    nim: reqRow.nim,
    prodiName: reqRow.unitName,
    prodiCode: reqRow.unitCode,
    researchLocation: reqRow.researchLocation,
    researchTitle: reqRow.researchTitle,
    stage: st,
    stageLabel,
    letterNumber: null,
    letterDate: null,
    rejectionReason: reqRow.rejectionReason,
    canDownloadPdf: false,
    submittedAt: reqRow.createdAt,
    updatedAt: reqRow.updatedAt,
  };
}

export async function downloadPublicResearchPermitPdf(
  rawCode: string,
  rawNim: string,
  meta: ClientMeta,
): Promise<{ buffer: Buffer; fileName: string }> {
  const code = rawCode.trim().toUpperCase();
  const nim = rawNim.trim().toUpperCase();

  const [issued] = await db
    .select({
      id: outgoingLetters.id,
      letterNumber: outgoingLetters.letterNumber,
      status: outgoingLetters.status,
      stampedFilePath: outgoingLetters.stampedFilePath,
      originalFilePath: outgoingLetters.originalFilePath,
      fileName: outgoingLetters.fileName,
    })
    .from(outgoingLetters)
    .where(
      and(
        eq(outgoingLetters.permitRequestCode, code),
        ilike(outgoingLetters.permitStudentNim, nim),
        isNull(outgoingLetters.deletedAt),
      ),
    )
    .limit(1);

  if (!issued || issued.status !== 'published') {
    throw new NotFoundError('Surat izin penelitian resmi belum tersedia untuk diunduh.');
  }

  const pdfPath = issued.stampedFilePath?.toLowerCase().endsWith('.pdf')
    ? issued.stampedFilePath
    : issued.originalFilePath?.toLowerCase().endsWith('.pdf')
      ? issued.originalFilePath
      : null;

  if (!pdfPath) {
    throw new NotFoundError('Berkas PDF surat izin penelitian belum tersedia.');
  }

  const buffer = await readStorageFile('private', pdfPath);

  await recordAuditLog({
    logName: 'research_permit',
    event: 'downloaded_public',
    description: `Unduhan publik surat izin penelitian ${code} (${issued.letterNumber ?? ''})`,
    subjectType: 'outgoing_letter',
    subjectId: issued.id,
    context: {
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return {
    buffer,
    fileName: issued.fileName ?? `izin-penelitian-${code}.pdf`,
  };
}

export async function listResearchPermitRequests(
  actor: AuthUserContext,
  query: ResearchPermitListQuery,
): Promise<{
  items: ResearchPermitAdminItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}> {
  assertCanViewResearchPermits(actor);

  const conditions: SQL[] = [];
  if (query.status) conditions.push(eq(researchPermitRequests.status, query.status));
  if (query.unitId) conditions.push(eq(researchPermitRequests.unitId, query.unitId));
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(researchPermitRequests.requestCode, pattern),
        ilike(researchPermitRequests.studentName, pattern),
        ilike(researchPermitRequests.nim, pattern),
        ilike(researchPermitRequests.researchLocation, pattern),
        ilike(researchPermitRequests.researchTitle, pattern),
      ) as SQL,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const [countRow] = await db
    .select({ total: count() })
    .from(researchPermitRequests)
    .where(whereClause);
  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      id: researchPermitRequests.id,
      uuid: researchPermitRequests.uuid,
      requestCode: researchPermitRequests.requestCode,
      studentName: researchPermitRequests.studentName,
      nim: researchPermitRequests.nim,
      phone: researchPermitRequests.phone,
      unitId: researchPermitRequests.unitId,
      unitCode: units.code,
      unitName: units.name,
      unitParentId: units.parentId,
      unitTemplatePath: units.researchPermitTemplatePath,
      unitTemplateName: units.researchPermitTemplateName,
      destinationAttention: researchPermitRequests.destinationAttention,
      researchLocation: researchPermitRequests.researchLocation,
      researchTitle: researchPermitRequests.researchTitle,
      status: researchPermitRequests.status,
      rejectionReason: researchPermitRequests.rejectionReason,
      errorMessage: researchPermitRequests.errorMessage,
      adminNotes: researchPermitRequests.adminNotes,
      processedByName: users.name,
      processedAt: researchPermitRequests.processedAt,
      createdAt: researchPermitRequests.createdAt,
    })
    .from(researchPermitRequests)
    .innerJoin(units, eq(researchPermitRequests.unitId, units.id))
    .leftJoin(users, eq(researchPermitRequests.processedBy, users.id))
    .where(whereClause)
    .orderBy(desc(researchPermitRequests.createdAt))
    .limit(query.limit)
    .offset(offset);

  const parentIds = Array.from(
    new Set(rows.map((r) => r.unitParentId).filter((id): id is number => id !== null)),
  );
  const facultyMap = new Map<
    number,
    { code: string; name: string; templatePath: string | null; templateName: string | null }
  >();
  if (parentIds.length > 0) {
    const facRows = await db
      .select({
        id: units.id,
        code: units.code,
        name: units.name,
        templatePath: units.researchPermitTemplatePath,
        templateName: units.researchPermitTemplateName,
      })
      .from(units)
      .where(inArray(units.id, parentIds));
    for (const f of facRows) facultyMap.set(f.id, f);
  }

  return {
    items: rows.map((r) => {
      const fac = r.unitParentId ? (facultyMap.get(r.unitParentId) ?? null) : null;
      const eff = resolveEffectiveTemplate(
        { templatePath: r.unitTemplatePath, templateName: r.unitTemplateName, code: r.unitCode },
        fac,
      );
      return {
        id: r.id,
        uuid: r.uuid,
        requestCode: r.requestCode,
        studentName: r.studentName,
        nim: r.nim,
        phone: r.phone,
        unitId: r.unitId,
        unitCode: r.unitCode,
        unitName: r.unitName,
        facultyName: fac?.name ?? null,
        destinationAttention: r.destinationAttention,
        researchLocation: r.researchLocation,
        researchTitle: r.researchTitle,
        status: r.status as ResearchPermitStatus,
        rejectionReason: r.rejectionReason,
        errorMessage: r.errorMessage,
        adminNotes: r.adminNotes,
        templateSource: eff?.source ?? 'fallback_pdf',
        processedByName: r.processedByName ?? null,
        processedAt: r.processedAt,
        createdAt: r.createdAt,
      };
    }),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function issueSingleResearchPermit(
  id: number,
  input: IssueResearchPermitInput,
  actor: AuthUserContext,
): Promise<{
  mode: 'queued' | 'sync';
  outgoingLetterId?: number;
  letterNumber?: string;
  jobId?: string;
}> {
  assertCanManageResearchPermits(actor);

  const reqRow = await findResearchPermitById(id);

  if (!reqRow) {
    throw new NotFoundError('Permohonan izin penelitian tidak ditemukan.');
  }
  if (reqRow.status === 'queued') {
    throw new ConflictError('Permohonan ini sudah berada dalam antrean pemrosesan.');
  }

  const now = new Date();
  await db
    .update(researchPermitRequests)
    .set({
      status: 'queued',
      errorMessage: null,
      rejectionReason: null,
      adminNotes: input.adminNotes ?? null,
      generationOptions: {
        requiresWetSignature: input.requiresWetSignature,
        ...(input.letterDate ? { letterDate: input.letterDate } : {}),
      },
      processedBy: actor.id,
      processedAt: now,
      updatedAt: now,
    })
    .where(eq(researchPermitRequests.id, id));

  const dispatched = await dispatchResearchPermitJob({
    requestId: id,
    actorId: actor.id,
    requiresWetSignature: input.requiresWetSignature,
    letterDate: input.letterDate,
  });

  if (dispatched.mode === 'sync') {
    return {
      mode: 'sync',
      outgoingLetterId: dispatched.result.outgoingLetterId,
      letterNumber: dispatched.result.letterNumber,
    };
  }
  return { mode: 'queued', jobId: dispatched.jobId };
}

export async function issueBulkResearchPermits(
  input: BulkIssueResearchPermitInput,
  actor: AuthUserContext,
): Promise<{
  issuedCount: number;
  queuedCount: number;
  failed: Array<{ id: number; message: string }>;
}> {
  assertCanManageResearchPermits(actor);

  let issuedCount = 0;
  let queuedCount = 0;
  const failed: Array<{ id: number; message: string }> = [];

  for (const id of Array.from(new Set(input.ids))) {
    try {
      const res = await issueSingleResearchPermit(
        id,
        {
          requiresWetSignature: input.requiresWetSignature,
          letterDate: input.letterDate,
        },
        actor,
      );
      if (res.mode === 'sync') issuedCount++;
      else queuedCount++;
    } catch (err) {
      failed.push({
        id,
        message: err instanceof Error ? err.message : 'Gagal menerbitkan',
      });
    }
  }

  return { issuedCount, queuedCount, failed };
}

export async function rejectResearchPermit(
  id: number,
  rejectionReason: string,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  assertCanManageResearchPermits(actor);

  const [reqRow] = await db
    .select({ id: researchPermitRequests.id, requestCode: researchPermitRequests.requestCode })
    .from(researchPermitRequests)
    .where(eq(researchPermitRequests.id, id))
    .limit(1);

  if (!reqRow) {
    throw new NotFoundError('Permohonan izin penelitian tidak ditemukan.');
  }

  const now = new Date();
  await db
    .update(researchPermitRequests)
    .set({
      status: 'rejected',
      rejectionReason,
      processedBy: actor.id,
      processedAt: now,
      updatedAt: now,
    })
    .where(eq(researchPermitRequests.id, id));

  await recordAuditLog({
    logName: 'research_permit',
    event: 'rejected',
    description: `Menolak permohonan izin penelitian ${reqRow.requestCode}`,
    subjectType: 'research_permit_request',
    subjectId: id,
    newValues: { status: 'rejected', rejectionReason },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });
}

export async function deleteResearchPermitRequest(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  assertCanDeleteResearchPermits(actor);

  const [reqRow] = await db
    .select({ id: researchPermitRequests.id, requestCode: researchPermitRequests.requestCode })
    .from(researchPermitRequests)
    .where(eq(researchPermitRequests.id, id))
    .limit(1);

  if (!reqRow) {
    throw new NotFoundError('Permohonan izin penelitian tidak ditemukan.');
  }

  await db.delete(researchPermitRequests).where(eq(researchPermitRequests.id, id));

  await recordAuditLog({
    logName: 'research_permit',
    event: 'deleted',
    description: `Menghapus staging permohonan izin penelitian ${reqRow.requestCode}`,
    subjectType: 'research_permit_request',
    subjectId: id,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });
}

export async function listUnitTemplates(actor: AuthUserContext): Promise<UnitTemplateInfo[]> {
  assertCanViewResearchPermits(actor);

  const rows = await db
    .select({
      id: units.id,
      code: units.code,
      name: units.name,
      type: units.type,
      degreeLevel: units.degreeLevel,
      parentId: units.parentId,
      templatePath: units.researchPermitTemplatePath,
      templateName: units.researchPermitTemplateName,
    })
    .from(units)
    .where(
      and(
        eq(units.isActive, true),
        isNull(units.deletedAt),
        inArray(units.type, ['fakultas', 'prodi']),
      ),
    )
    .orderBy(asc(units.materializedPath), asc(units.name));

  const byId = new Map(rows.map((u) => [u.id, u]));

  return rows.map((u) => {
    const parent = u.parentId ? (byId.get(u.parentId) ?? null) : null;
    const eff =
      u.type === 'prodi'
        ? resolveEffectiveTemplate(u, parent)
        : u.templatePath
          ? {
              path: u.templatePath,
              name: u.templateName ?? 'template.docx',
              source: 'fakultas' as const,
              sourceUnitCode: u.code,
            }
          : null;

    return {
      id: u.id,
      code: u.code,
      name: u.name,
      type: u.type,
      degreeLevel: u.degreeLevel,
      parentId: u.parentId,
      parentCode: parent?.code ?? null,
      parentName: parent?.name ?? null,
      ownTemplateName: u.templateName,
      hasOwnTemplate: Boolean(u.templatePath),
      effectiveSource: eff?.source ?? 'fallback_pdf',
      effectiveTemplateName: eff?.name ?? null,
    };
  });
}

export async function uploadUnitTemplate(
  unitId: number,
  file: { buffer: Buffer; fileName: string },
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<UnitTemplateInfo[]> {
  assertCanManageResearchPermits(actor);

  const validated = validateWordBuffer(file.buffer, file.fileName);
  if (validated.extension !== 'docx') {
    throw new BadRequestError('Template izin penelitian wajib berformat Microsoft Word .docx.');
  }

  const [unitRow] = await db
    .select({
      id: units.id,
      code: units.code,
      type: units.type,
      oldPath: units.researchPermitTemplatePath,
    })
    .from(units)
    .where(and(eq(units.id, unitId), isNull(units.deletedAt)))
    .limit(1);

  if (!unitRow || (unitRow.type !== 'prodi' && unitRow.type !== 'fakultas')) {
    throw new BadRequestError(
      'Template izin penelitian hanya dapat dipasang pada unit Fakultas atau Prodi.',
    );
  }

  const safeCode = sanitizeCodeSegment(unitRow.code);
  const relPath = `templates/research-permits/${safeCode}-${Date.now()}.docx`;
  await writeStorageFile('private', relPath, file.buffer);

  await db
    .update(units)
    .set({
      researchPermitTemplatePath: relPath,
      researchPermitTemplateName: file.fileName,
      updatedAt: new Date(),
    })
    .where(eq(units.id, unitId));

  if (unitRow.oldPath && unitRow.oldPath !== relPath) {
    await deleteStorageFile('private', unitRow.oldPath);
  }

  await recordAuditLog({
    logName: 'research_permit',
    event: 'template_uploaded',
    description: `Mengunggah template .docx izin penelitian untuk unit ${unitRow.code}`,
    subjectType: 'unit',
    subjectId: unitId,
    newValues: { templateName: file.fileName },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return listUnitTemplates(actor);
}

export async function deleteUnitTemplate(
  unitId: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  assertCanManageResearchPermits(actor);

  const [unitRow] = await db
    .select({
      id: units.id,
      code: units.code,
      oldPath: units.researchPermitTemplatePath,
    })
    .from(units)
    .where(eq(units.id, unitId))
    .limit(1);

  if (!unitRow) throw new NotFoundError('Unit tidak ditemukan.');

  await db
    .update(units)
    .set({
      researchPermitTemplatePath: null,
      researchPermitTemplateName: null,
      updatedAt: new Date(),
    })
    .where(eq(units.id, unitId));

  if (unitRow.oldPath) {
    await deleteStorageFile('private', unitRow.oldPath);
  }

  await recordAuditLog({
    logName: 'research_permit',
    event: 'template_deleted',
    description: `Menghapus template .docx izin penelitian unit ${unitRow.code}`,
    subjectType: 'unit',
    subjectId: unitId,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });
}

export async function downloadUnitTemplate(
  unitId: number,
  actor: AuthUserContext,
): Promise<{ buffer: Buffer; fileName: string }> {
  assertCanViewResearchPermits(actor);

  const [unitRow] = await db
    .select({
      code: units.code,
      templatePath: units.researchPermitTemplatePath,
      templateName: units.researchPermitTemplateName,
    })
    .from(units)
    .where(eq(units.id, unitId))
    .limit(1);

  if (!unitRow?.templatePath) {
    throw new NotFoundError('Template .docx belum diunggah untuk unit ini.');
  }

  const buffer = await readStorageFile('private', unitRow.templatePath);
  return {
    buffer,
    fileName: unitRow.templateName ?? `template-${unitRow.code}.docx`,
  };
}
