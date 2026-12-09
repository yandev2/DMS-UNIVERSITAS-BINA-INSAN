import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  accreditationCriteria,
  criterionIncomingLetter,
  incomingLetterRecipients,
  incomingLetters,
  units,
  users,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  type CorrespondenceLetterType,
  type CreateIncomingLetterInput,
  type IncomingLetterListQuery,
  type IncomingLetterStatus,
  type LetterPriority,
  type LetterRelationType,
  type UpdateIncomingLetterInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { env } from '../../core/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../core/errors/app-error.js';
import { buildStandardLetterPath } from '../../core/files/document-naming.js';
import { validatePdfBuffer } from '../../core/files/file-validator.js';
import { deleteStorageFile, readStorageFile, writeStorageFile } from '../../core/files/storage.js';
import { generateAtomicIncomingAgendaNumber } from '../../core/numbering/document-numbering.js';
import { stampPdfWithQr } from '../../core/pdf-docx/pdf-stamper.js';
import {
  hasPermission,
  isSubtreeLeader,
  isSuperAdmin,
  isUnitInCommandScope,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import {
  assertNoActiveReplies,
  cleanupSingletonThread,
  getThreadTimeline,
  syncThreadOnSaved,
  validateCorrespondenceLink,
  type CorrespondenceTimelineItem,
} from './correspondence.service.js';
import {
  canAccessIncomingLetter,
  canForceDeleteIncomingLetter,
  canManageCentralLetters,
  canMarkIncomingStepRead,
  canRestoreIncomingLetter,
} from './letter.policy.js';
import {
  findActiveIncomingLetterById,
  findIncomingLetterByIdIncludingTrashed,
} from './letter.repository.js';
import { syncIncomingLetterToBorang } from '../borang/borang-sync.service.js';

export interface UploadedLetterFile {
  buffer: Buffer;
  fileName: string;
}

export interface IncomingLetterListItem {
  id: number;
  uuid: string;
  agendaNumber: string | null;
  subject: string;
  senderName: string;
  externalLetterNumber: string | null;
  receivedDate: string;
  priority: LetterPriority;
  status: IncomingLetterStatus;
  currentStep: number;
  totalSteps: number;
  hasFile: boolean;
  isBorang: boolean;
  threadUuid: string | null;
  unitId: number;
  unitCode: string;
  unitName: string;
  registeredByName: string;
  isMyTurn: boolean;
  createdAt: Date;
  deletedAt: Date | null;
}

export interface IncomingRecipientDetail {
  id: number;
  stepOrder: number;
  recipientUserId: number;
  recipientName: string;
  recipientEmail: string;
  recipientUnitCode: string | null;
  recipientPositionSnapshot: string | null;
  instructionNote: string | null;
  dispositionNote: string | null;
  status: string;
  notifiedAt: Date | null;
  openedAt: Date | null;
  readAt: Date | null;
}

export interface IncomingLetterDetail {
  id: number;
  uuid: string;
  unitId: number;
  unitCode: string;
  unitName: string;
  academicYearId: number | null;
  registeredBy: number;
  registeredByName: string;
  senderName: string;
  externalLetterNumber: string | null;
  externalLetterDate: string | null;
  receivedDate: string;
  agendaNumber: string | null;
  subject: string;
  summary: string | null;
  priority: LetterPriority;
  status: IncomingLetterStatus;
  currentStep: number;
  totalSteps: number;
  isBorang: boolean;
  hasFile: boolean;
  fileName: string | null;
  threadUuid: string | null;
  replyToLetterType: CorrespondenceLetterType | null;
  replyToLetterId: number | null;
  relationType: LetterRelationType | null;
  createdAt: Date;
  updatedAt: Date;
  recipients: IncomingRecipientDetail[];
  criteria: Array<{ id: number; code: string; name: string; instrument: string }>;
  threadTimeline: CorrespondenceTimelineItem[];
  permissions: {
    canMarkRead: boolean;
    canUploadScan: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canStream: boolean;
  };
}

export interface RecipientCandidateItem {
  id: number;
  name: string;
  email: string;
  positionTitle: string | null;
  unitId: number | null;
  unitCode: string | null;
  unitName: string | null;
  unitMaterializedPath: string | null;
  isUnitHead: boolean;
}

function buildIncomingLetterUrl(id: number): string {
  const base = env.WEB_PUBLIC_URL.replace(/\/+$/, '');
  return `${base}/admin/letters/incoming/${id}`;
}

function buildIncomingScopeSql(actor: AuthUserContext): SQL | undefined {
  if (canManageCentralLetters(actor) || hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) {
    return undefined;
  }

  const branches: SQL[] = [
    eq(incomingLetters.registeredBy, actor.id),
    sql`EXISTS (
      SELECT 1 FROM incoming_letter_recipients r
      WHERE r.incoming_letter_id = ${incomingLetters.id}
        AND r.recipient_user_id = ${actor.id}
        AND r.step_order <= ${incomingLetters.currentStep}
    )`,
  ];

  if (isSubtreeLeader(actor) && actor.unitMaterializedPath) {
    const prefix = actor.unitMaterializedPath;
    branches.push(
      and(
        eq(incomingLetters.status, 'completed'),
        sql`(${units.materializedPath} = ${prefix} OR ${units.materializedPath} LIKE ${`${prefix}.%`})`,
      ) as SQL,
    );
  } else if (actor.unitId !== null) {
    branches.push(
      and(eq(incomingLetters.status, 'completed'), eq(incomingLetters.unitId, actor.unitId)) as SQL,
    );
  }

  return or(...branches);
}

export async function listIncomingLetters(
  actor: AuthUserContext,
  query: IncomingLetterListQuery,
): Promise<{
  items: IncomingLetterListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}> {
  const conditions: SQL[] = [
    query.trashed ? isNotNull(incomingLetters.deletedAt) : isNull(incomingLetters.deletedAt),
  ];

  const scopeSql = buildIncomingScopeSql(actor);
  if (scopeSql) conditions.push(scopeSql);

  if (query.status) conditions.push(eq(incomingLetters.status, query.status));
  if (query.priority) conditions.push(eq(incomingLetters.priority, query.priority));
  if (query.unitId) conditions.push(eq(incomingLetters.unitId, query.unitId));
  if (query.academicYearId)
    conditions.push(eq(incomingLetters.academicYearId, query.academicYearId));
  if (query.isBorang !== undefined) conditions.push(eq(incomingLetters.isBorang, query.isBorang));

  if (query.hasThread === true) {
    conditions.push(isNotNull(incomingLetters.threadUuid));
  } else if (query.hasThread === false) {
    conditions.push(isNull(incomingLetters.threadUuid));
  }

  if (query.hasFile === true) {
    conditions.push(
      or(
        isNotNull(incomingLetters.originalFilePath),
        isNotNull(incomingLetters.stampedFilePath),
      ) as SQL,
    );
  } else if (query.hasFile === false || query.missingFile) {
    conditions.push(
      and(isNull(incomingLetters.originalFilePath), isNull(incomingLetters.stampedFilePath)) as SQL,
    );
  }

  if (query.dateFrom) conditions.push(gte(incomingLetters.receivedDate, query.dateFrom));
  if (query.dateTo) conditions.push(lte(incomingLetters.receivedDate, query.dateTo));

  if (query.myTurn) {
    conditions.push(
      and(
        eq(incomingLetters.status, 'in_progress'),
        sql`EXISTS (
          SELECT 1 FROM incoming_letter_recipients r
          WHERE r.incoming_letter_id = ${incomingLetters.id}
            AND r.recipient_user_id = ${actor.id}
            AND r.step_order = ${incomingLetters.currentStep}
            AND r.status = 'unread'
        )`,
      ) as SQL,
    );
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(incomingLetters.agendaNumber, pattern),
        ilike(incomingLetters.subject, pattern),
        ilike(incomingLetters.senderName, pattern),
        ilike(incomingLetters.externalLetterNumber, pattern),
      ) as SQL,
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRow] = await db
    .select({ total: count() })
    .from(incomingLetters)
    .innerJoin(units, eq(incomingLetters.unitId, units.id))
    .where(whereClause);

  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      id: incomingLetters.id,
      uuid: incomingLetters.uuid,
      agendaNumber: incomingLetters.agendaNumber,
      subject: incomingLetters.subject,
      senderName: incomingLetters.senderName,
      externalLetterNumber: incomingLetters.externalLetterNumber,
      receivedDate: incomingLetters.receivedDate,
      priority: incomingLetters.priority,
      status: incomingLetters.status,
      currentStep: incomingLetters.currentStep,
      totalSteps: incomingLetters.totalSteps,
      originalFilePath: incomingLetters.originalFilePath,
      stampedFilePath: incomingLetters.stampedFilePath,
      isBorang: incomingLetters.isBorang,
      threadUuid: incomingLetters.threadUuid,
      unitId: incomingLetters.unitId,
      unitCode: units.code,
      unitName: units.name,
      registeredByName: users.name,
      createdAt: incomingLetters.createdAt,
      deletedAt: incomingLetters.deletedAt,
    })
    .from(incomingLetters)
    .innerJoin(units, eq(incomingLetters.unitId, units.id))
    .innerJoin(users, eq(incomingLetters.registeredBy, users.id))
    .where(whereClause)
    .orderBy(query.trashed ? desc(incomingLetters.deletedAt) : desc(incomingLetters.createdAt))
    .limit(query.limit)
    .offset(offset);

  // Cek apakah baris-baris ini sedang giliran baca actor
  const myTurnSet = new Set<number>();
  if (rows.length > 0) {
    const turnRows = await db
      .select({
        incomingLetterId: incomingLetterRecipients.incomingLetterId,
        stepOrder: incomingLetterRecipients.stepOrder,
      })
      .from(incomingLetterRecipients)
      .where(
        and(
          inArray(
            incomingLetterRecipients.incomingLetterId,
            rows.map((r) => r.id),
          ),
          eq(incomingLetterRecipients.recipientUserId, actor.id),
          eq(incomingLetterRecipients.status, 'unread'),
        ),
      );
    const stepByLetter = new Map(rows.map((r) => [r.id, r]));
    for (const tr of turnRows) {
      const parent = stepByLetter.get(tr.incomingLetterId);
      if (parent && parent.status === 'in_progress' && parent.currentStep === tr.stepOrder) {
        myTurnSet.add(tr.incomingLetterId);
      }
    }
  }

  return {
    items: rows.map((r) => ({
      id: r.id,
      uuid: r.uuid,
      agendaNumber: r.agendaNumber,
      subject: r.subject,
      senderName: r.senderName,
      externalLetterNumber: r.externalLetterNumber,
      receivedDate: r.receivedDate,
      priority: r.priority as LetterPriority,
      status: r.status as IncomingLetterStatus,
      currentStep: r.currentStep,
      totalSteps: r.totalSteps,
      hasFile: Boolean(r.stampedFilePath || r.originalFilePath),
      isBorang: r.isBorang,
      threadUuid: r.threadUuid,
      unitId: r.unitId,
      unitCode: r.unitCode,
      unitName: r.unitName,
      registeredByName: r.registeredByName,
      isMyTurn: myTurnSet.has(r.id),
      createdAt: r.createdAt,
      deletedAt: r.deletedAt,
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function createIncomingLetter(
  input: CreateIncomingLetterInput,
  pdfFile: UploadedLetterFile | null,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<IncomingLetterDetail> {
  if (pdfFile) {
    validatePdfBuffer(pdfFile.buffer, pdfFile.fileName);
  }

  const [unitRow] = await db
    .select({ id: units.id, code: units.code, name: units.name })
    .from(units)
    .where(and(eq(units.id, input.unitId), eq(units.isActive, true)))
    .limit(1);

  if (!unitRow) {
    throw new NotFoundError('Unit tujuan surat masuk tidak ditemukan atau tidak aktif.');
  }

  // Normalisasi penerima berjenjang 1..6
  const sortedRecipients = [...input.recipients].sort((a, b) => a.stepOrder - b.stepOrder);
  const recipientUserIds = sortedRecipients.map((r) => r.recipientUserId);
  const userSnapshots = new Map<number, { id: number; positionTitle: string | null }>();

  if (recipientUserIds.length > 0) {
    const userRows = await db
      .select({ id: users.id, positionTitle: users.positionTitle })
      .from(users)
      .where(and(inArray(users.id, recipientUserIds), eq(users.isActive, true)));

    for (const u of userRows) {
      userSnapshots.set(u.id, u);
    }

    for (const r of sortedRecipients) {
      if (!userSnapshots.has(r.recipientUserId)) {
        throw new BadRequestError(
          `Penerima disposisi pada tahap #${r.stepOrder} tidak ditemukan atau tidak aktif.`,
        );
      }
    }
  }

  const receivedDateObj = new Date(`${input.receivedDate}T00:00:00Z`);
  const now = new Date();
  let createdId = 0;
  let generatedAgenda = '';

  await db.transaction(async (tx) => {
    await validateCorrespondenceLink(
      tx,
      'incoming_letter',
      null,
      input.replyToLetterType,
      input.replyToLetterId,
    );

    const numbering = await generateAtomicIncomingAgendaNumber(tx, {
      unitId: unitRow.id,
      unitCode: unitRow.code,
      date: receivedDateObj,
    });
    generatedAgenda = numbering.agendaNumber;

    const totalSteps = sortedRecipients.length;
    const initialStatus: IncomingLetterStatus = totalSteps > 0 ? 'in_progress' : 'completed';
    const initialStep = totalSteps > 0 ? 1 : 0;

    const [inserted] = await tx
      .insert(incomingLetters)
      .values({
        unitId: unitRow.id,
        academicYearId: input.academicYearId ?? null,
        replyToLetterType: input.replyToLetterType ?? null,
        replyToLetterId: input.replyToLetterId ?? null,
        relationType: input.replyToLetterId ? (input.relationType ?? 'reply') : null,
        isBorang: input.isBorang,
        registeredBy: actor.id,
        senderName: input.senderName,
        externalLetterNumber: input.externalLetterNumber ?? null,
        externalLetterDate: input.externalLetterDate ?? null,
        receivedDate: input.receivedDate,
        agendaNumber: numbering.agendaNumber,
        sequenceYear: numbering.sequenceYear,
        sequenceNumber: numbering.sequenceNumber,
        subject: input.subject,
        summary: input.summary ?? null,
        priority: input.priority,
        status: initialStatus,
        currentStep: initialStep,
        totalSteps,
      })
      .returning({ id: incomingLetters.id });

    if (!inserted) {
      throw new Error('Gagal menyimpan registrasi surat masuk.');
    }
    createdId = inserted.id;

    if (pdfFile) {
      const origTarget = buildStandardLetterPath({
        kind: 'incoming',
        unitCode: unitRow.code,
        subject: input.subject,
        extension: 'pdf',
        date: receivedDateObj,
        suffix: `id-${createdId}`,
      });
      await writeStorageFile('private', origTarget.relativePath, pdfFile.buffer);

      const stamped = await stampPdfWithQr({
        pdfBuffer: pdfFile.buffer,
        documentNumber: numbering.agendaNumber,
        verifyUrl: buildIncomingLetterUrl(createdId),
        subtitle: 'Agenda Surat Masuk UNIVBI',
        position: 'top_right',
      });

      const stampedTarget = buildStandardLetterPath({
        kind: 'incoming',
        unitCode: unitRow.code,
        subject: input.subject,
        extension: 'pdf',
        date: receivedDateObj,
        suffix: `id-${createdId}-stamped`,
      });
      await writeStorageFile('private', stampedTarget.relativePath, stamped.buffer);

      await tx
        .update(incomingLetters)
        .set({
          originalFilePath: origTarget.relativePath,
          stampedFilePath: stampedTarget.relativePath,
          fileName: origTarget.fileName,
          updatedAt: new Date(),
        })
        .where(eq(incomingLetters.id, createdId));
    }

    if (sortedRecipients.length > 0) {
      await tx.insert(incomingLetterRecipients).values(
        sortedRecipients.map((r, index) => ({
          incomingLetterId: createdId,
          stepOrder: index + 1,
          recipientUserId: r.recipientUserId,
          recipientPositionSnapshot: userSnapshots.get(r.recipientUserId)?.positionTitle ?? null,
          instructionNote: r.instructionNote ?? null,
          status: index === 0 ? 'unread' : 'waiting',
          notifiedAt: index === 0 ? now : null,
        })),
      );
    }

    if (input.isBorang && input.criterionIds.length > 0) {
      const uniqueCritIds = Array.from(new Set(input.criterionIds));
      await tx.insert(criterionIncomingLetter).values(
        uniqueCritIds.map((critId, idx) => ({
          incomingLetterId: createdId,
          accreditationCriterionId: critId,
          orderIndex: idx + 1,
        })),
      );
    }

    if (input.replyToLetterId) {
      await syncThreadOnSaved(tx, 'incoming_letter', createdId);
    }
  });

  await recordAuditLog({
    logName: 'incoming_letter',
    event: 'created',
    description: `Registrasi surat masuk ${generatedAgenda} — ${input.subject}`,
    subjectType: 'incoming_letter',
    subjectId: createdId,
    newValues: {
      agendaNumber: generatedAgenda,
      senderName: input.senderName,
      subject: input.subject,
      unitId: input.unitId,
      totalSteps: sortedRecipients.length,
      hasFile: Boolean(pdfFile),
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncIncomingLetterToBorang(createdId);
  return getIncomingLetterDetail(createdId, actor);
}

export async function getIncomingLetterDetail(
  id: number,
  actor: AuthUserContext,
): Promise<IncomingLetterDetail> {
  const [row] = await db
    .select({
      id: incomingLetters.id,
      uuid: incomingLetters.uuid,
      unitId: incomingLetters.unitId,
      unitCode: units.code,
      unitName: units.name,
      unitMaterializedPath: units.materializedPath,
      academicYearId: incomingLetters.academicYearId,
      registeredBy: incomingLetters.registeredBy,
      registeredByName: users.name,
      senderName: incomingLetters.senderName,
      externalLetterNumber: incomingLetters.externalLetterNumber,
      externalLetterDate: incomingLetters.externalLetterDate,
      receivedDate: incomingLetters.receivedDate,
      agendaNumber: incomingLetters.agendaNumber,
      subject: incomingLetters.subject,
      summary: incomingLetters.summary,
      priority: incomingLetters.priority,
      status: incomingLetters.status,
      currentStep: incomingLetters.currentStep,
      totalSteps: incomingLetters.totalSteps,
      isBorang: incomingLetters.isBorang,
      originalFilePath: incomingLetters.originalFilePath,
      stampedFilePath: incomingLetters.stampedFilePath,
      fileName: incomingLetters.fileName,
      threadUuid: incomingLetters.threadUuid,
      replyToLetterType: incomingLetters.replyToLetterType,
      replyToLetterId: incomingLetters.replyToLetterId,
      relationType: incomingLetters.relationType,
      createdAt: incomingLetters.createdAt,
      updatedAt: incomingLetters.updatedAt,
      deletedAt: incomingLetters.deletedAt,
    })
    .from(incomingLetters)
    .innerJoin(units, eq(incomingLetters.unitId, units.id))
    .innerJoin(users, eq(incomingLetters.registeredBy, users.id))
    .where(and(eq(incomingLetters.id, id), isNull(incomingLetters.deletedAt)))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Surat masuk tidak ditemukan.');
  }

  const recipientRows = await db
    .select({
      id: incomingLetterRecipients.id,
      stepOrder: incomingLetterRecipients.stepOrder,
      recipientUserId: incomingLetterRecipients.recipientUserId,
      recipientName: users.name,
      recipientEmail: users.email,
      recipientUnitCode: units.code,
      recipientPositionSnapshot: incomingLetterRecipients.recipientPositionSnapshot,
      instructionNote: incomingLetterRecipients.instructionNote,
      dispositionNote: incomingLetterRecipients.dispositionNote,
      status: incomingLetterRecipients.status,
      notifiedAt: incomingLetterRecipients.notifiedAt,
      openedAt: incomingLetterRecipients.openedAt,
      readAt: incomingLetterRecipients.readAt,
    })
    .from(incomingLetterRecipients)
    .innerJoin(users, eq(incomingLetterRecipients.recipientUserId, users.id))
    .leftJoin(units, eq(users.unitId, units.id))
    .where(eq(incomingLetterRecipients.incomingLetterId, row.id))
    .orderBy(asc(incomingLetterRecipients.stepOrder));

  const policyTarget = {
    unitId: row.unitId,
    unitMaterializedPath: row.unitMaterializedPath,
    registeredBy: row.registeredBy,
    status: row.status as IncomingLetterStatus,
    currentStep: row.currentStep,
    deletedAt: row.deletedAt,
    recipients: recipientRows.map((r) => ({
      recipientUserId: r.recipientUserId,
      stepOrder: r.stepOrder,
      status: r.status,
    })),
  };

  if (!canAccessIncomingLetter(actor, policyTarget)) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk mengakses surat masuk ini.');
  }

  // Rekam `opened_at` secara senyap saat penerima aktif pertama kali membuka detail surat
  const activeStepRow = recipientRows.find(
    (r) =>
      r.recipientUserId === actor.id &&
      r.stepOrder === row.currentStep &&
      r.status === 'unread' &&
      r.openedAt === null,
  );

  if (activeStepRow && row.status === 'in_progress') {
    const openedNow = new Date();
    await db
      .update(incomingLetterRecipients)
      .set({ openedAt: openedNow, updatedAt: openedNow })
      .where(eq(incomingLetterRecipients.id, activeStepRow.id));
    activeStepRow.openedAt = openedNow;
  }

  const [criteriaRows, threadTimeline] = await Promise.all([
    db
      .select({
        id: accreditationCriteria.id,
        code: accreditationCriteria.code,
        name: accreditationCriteria.name,
        instrument: accreditationCriteria.instrumentSource,
      })
      .from(criterionIncomingLetter)
      .innerJoin(
        accreditationCriteria,
        eq(criterionIncomingLetter.accreditationCriterionId, accreditationCriteria.id),
      )
      .where(eq(criterionIncomingLetter.incomingLetterId, row.id))
      .orderBy(asc(criterionIncomingLetter.orderIndex)),
    getThreadTimeline(row.threadUuid, actor),
  ]);

  const hasFile = Boolean(row.stampedFilePath || row.originalFilePath);
  const isOwnerOrCentral = canManageCentralLetters(actor) || row.registeredBy === actor.id;

  return {
    id: row.id,
    uuid: row.uuid,
    unitId: row.unitId,
    unitCode: row.unitCode,
    unitName: row.unitName,
    academicYearId: row.academicYearId,
    registeredBy: row.registeredBy,
    registeredByName: row.registeredByName,
    senderName: row.senderName,
    externalLetterNumber: row.externalLetterNumber,
    externalLetterDate: row.externalLetterDate,
    receivedDate: row.receivedDate,
    agendaNumber: row.agendaNumber,
    subject: row.subject,
    summary: row.summary,
    priority: row.priority as LetterPriority,
    status: row.status as IncomingLetterStatus,
    currentStep: row.currentStep,
    totalSteps: row.totalSteps,
    isBorang: row.isBorang,
    hasFile,
    fileName: row.fileName,
    threadUuid: row.threadUuid,
    replyToLetterType: row.replyToLetterType as CorrespondenceLetterType | null,
    replyToLetterId: row.replyToLetterId,
    relationType: row.relationType as LetterRelationType | null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    recipients: recipientRows,
    criteria: criteriaRows,
    threadTimeline,
    permissions: {
      canMarkRead: canMarkIncomingStepRead(actor, policyTarget),
      canUploadScan: isOwnerOrCentral,
      canEdit:
        isSuperAdmin(actor) ||
        canManageCentralLetters(actor) ||
        (isOwnerOrCentral && hasPermission(actor, 'update:incoming_letter')),
      canDelete:
        isOwnerOrCentral && (isSuperAdmin(actor) || hasPermission(actor, 'delete:incoming_letter')),
      canStream: hasFile,
    },
  };
}

export async function updateIncomingLetter(
  id: number,
  input: UpdateIncomingLetterInput,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<IncomingLetterDetail> {
  const [existing] = await db
    .select({
      id: incomingLetters.id,
      unitId: incomingLetters.unitId,
      registeredBy: incomingLetters.registeredBy,
      subject: incomingLetters.subject,
      senderName: incomingLetters.senderName,
      isBorang: incomingLetters.isBorang,
      unitMaterializedPath: units.materializedPath,
    })
    .from(incomingLetters)
    .innerJoin(units, eq(incomingLetters.unitId, units.id))
    .where(and(eq(incomingLetters.id, id), isNull(incomingLetters.deletedAt)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError('Surat masuk tidak ditemukan.');
  }

  const canEditOwnOrUnit =
    hasPermission(actor, 'update:incoming_letter') &&
    (existing.registeredBy === actor.id ||
      isUnitInCommandScope(actor, existing.unitId, existing.unitMaterializedPath));

  if (!isSuperAdmin(actor) && !canManageCentralLetters(actor) && !canEditOwnOrUnit) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk mengubah surat masuk ini.');
  }

  if (input.unitId !== undefined) {
    const [unitRow] = await db
      .select({ id: units.id })
      .from(units)
      .where(and(eq(units.id, input.unitId), eq(units.isActive, true)))
      .limit(1);
    if (!unitRow) {
      throw new NotFoundError('Unit tujuan tidak ditemukan atau tidak aktif.');
    }
  }

  const nextIsBorang = input.isBorang ?? existing.isBorang;

  await db.transaction(async (tx) => {
    await tx
      .update(incomingLetters)
      .set({
        ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
        ...(input.academicYearId !== undefined ? { academicYearId: input.academicYearId } : {}),
        ...(input.senderName !== undefined ? { senderName: input.senderName } : {}),
        ...(input.externalLetterNumber !== undefined
          ? { externalLetterNumber: input.externalLetterNumber }
          : {}),
        ...(input.externalLetterDate !== undefined
          ? { externalLetterDate: input.externalLetterDate }
          : {}),
        ...(input.receivedDate !== undefined ? { receivedDate: input.receivedDate } : {}),
        ...(input.subject !== undefined ? { subject: input.subject } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.isBorang !== undefined ? { isBorang: input.isBorang } : {}),
        updatedAt: new Date(),
      })
      .where(eq(incomingLetters.id, id));

    if (input.isBorang !== undefined || input.criterionIds !== undefined) {
      await tx
        .delete(criterionIncomingLetter)
        .where(eq(criterionIncomingLetter.incomingLetterId, id));

      if (nextIsBorang && input.criterionIds && input.criterionIds.length > 0) {
        const uniqueCritIds = Array.from(new Set(input.criterionIds));
        await tx.insert(criterionIncomingLetter).values(
          uniqueCritIds.map((critId, idx) => ({
            incomingLetterId: id,
            accreditationCriterionId: critId,
            orderIndex: idx + 1,
          })),
        );
      }
    }
  });

  await recordAuditLog({
    logName: 'incoming_letter',
    event: 'updated',
    description: `Memperbarui surat masuk #${id} — ${input.subject ?? existing.subject}`,
    subjectType: 'incoming_letter',
    subjectId: id,
    newValues: {
      unitId: input.unitId,
      senderName: input.senderName,
      subject: input.subject,
      priority: input.priority,
      isBorang: input.isBorang,
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncIncomingLetterToBorang(id);
  return getIncomingLetterDetail(id, actor);
}

export async function markIncomingAsRead(
  id: number,
  dispositionNote: string | null | undefined,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<IncomingLetterDetail> {
  let nextStatus: IncomingLetterStatus = 'in_progress';
  let completedStep = 0;

  await db.transaction(async (tx) => {
    const [letter] = await tx
      .select({
        id: incomingLetters.id,
        status: incomingLetters.status,
        currentStep: incomingLetters.currentStep,
        totalSteps: incomingLetters.totalSteps,
        agendaNumber: incomingLetters.agendaNumber,
      })
      .from(incomingLetters)
      .where(and(eq(incomingLetters.id, id), isNull(incomingLetters.deletedAt)))
      .limit(1);

    if (!letter) {
      throw new NotFoundError('Surat masuk tidak ditemukan.');
    }
    if (letter.status !== 'in_progress') {
      throw new BadRequestError('Surat masuk ini sudah selesai didisposisikan.');
    }

    const [currentRec] = await tx
      .select()
      .from(incomingLetterRecipients)
      .where(
        and(
          eq(incomingLetterRecipients.incomingLetterId, id),
          eq(incomingLetterRecipients.stepOrder, letter.currentStep),
          eq(incomingLetterRecipients.recipientUserId, actor.id),
          eq(incomingLetterRecipients.status, 'unread'),
        ),
      )
      .limit(1);

    if (!currentRec) {
      throw new ForbiddenError('Anda bukan penerima aktif pada tahap disposisi saat ini.');
    }

    const now = new Date();
    completedStep = letter.currentStep;

    await tx
      .update(incomingLetterRecipients)
      .set({
        status: 'read',
        openedAt: currentRec.openedAt ?? now,
        readAt: now,
        dispositionNote: dispositionNote ?? null,
        updatedAt: now,
      })
      .where(eq(incomingLetterRecipients.id, currentRec.id));

    const [nextRec] = await tx
      .select({ id: incomingLetterRecipients.id, stepOrder: incomingLetterRecipients.stepOrder })
      .from(incomingLetterRecipients)
      .where(
        and(
          eq(incomingLetterRecipients.incomingLetterId, id),
          eq(incomingLetterRecipients.stepOrder, letter.currentStep + 1),
        ),
      )
      .limit(1);

    if (nextRec) {
      await tx
        .update(incomingLetterRecipients)
        .set({
          status: 'unread',
          notifiedAt: now,
          updatedAt: now,
        })
        .where(eq(incomingLetterRecipients.id, nextRec.id));

      await tx
        .update(incomingLetters)
        .set({
          currentStep: nextRec.stepOrder,
          updatedAt: now,
        })
        .where(eq(incomingLetters.id, id));
      nextStatus = 'in_progress';
    } else {
      await tx
        .update(incomingLetters)
        .set({
          status: 'completed',
          updatedAt: now,
        })
        .where(eq(incomingLetters.id, id));
      nextStatus = 'completed';
    }
  });

  await recordAuditLog({
    logName: 'incoming_letter',
    event: 'disposition_read',
    description: `Tahap disposisi #${completedStep} ditandai sudah dibaca (status surat: ${nextStatus})`,
    subjectType: 'incoming_letter',
    subjectId: id,
    newValues: {
      completedStep,
      status: nextStatus,
      dispositionNote: dispositionNote ?? null,
    },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return getIncomingLetterDetail(id, actor);
}

export async function uploadIncomingScanPdf(
  id: number,
  pdfFile: UploadedLetterFile,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<IncomingLetterDetail> {
  validatePdfBuffer(pdfFile.buffer, pdfFile.fileName);

  const [letter] = await db
    .select({
      id: incomingLetters.id,
      unitCode: units.code,
      registeredBy: incomingLetters.registeredBy,
      agendaNumber: incomingLetters.agendaNumber,
      subject: incomingLetters.subject,
      receivedDate: incomingLetters.receivedDate,
      originalFilePath: incomingLetters.originalFilePath,
      stampedFilePath: incomingLetters.stampedFilePath,
    })
    .from(incomingLetters)
    .innerJoin(units, eq(incomingLetters.unitId, units.id))
    .where(and(eq(incomingLetters.id, id), isNull(incomingLetters.deletedAt)))
    .limit(1);

  if (!letter) {
    throw new NotFoundError('Surat masuk tidak ditemukan.');
  }
  if (!canManageCentralLetters(actor) && letter.registeredBy !== actor.id) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk mengunggah scan PDF surat masuk ini.');
  }

  const dateObj = new Date(`${letter.receivedDate}T00:00:00Z`);
  const stampSuffix = `id-${letter.id}-${Date.now()}`;

  const origTarget = buildStandardLetterPath({
    kind: 'incoming',
    unitCode: letter.unitCode,
    subject: letter.subject,
    extension: 'pdf',
    date: dateObj,
    suffix: stampSuffix,
  });
  await writeStorageFile('private', origTarget.relativePath, pdfFile.buffer);

  const stamped = await stampPdfWithQr({
    pdfBuffer: pdfFile.buffer,
    documentNumber: letter.agendaNumber ?? `SM-${letter.id}`,
    verifyUrl: buildIncomingLetterUrl(letter.id),
    subtitle: 'Agenda Surat Masuk UNIVBI',
    position: 'top_right',
  });

  const stampedTarget = buildStandardLetterPath({
    kind: 'incoming',
    unitCode: letter.unitCode,
    subject: letter.subject,
    extension: 'pdf',
    date: dateObj,
    suffix: `${stampSuffix}-stamped`,
  });
  await writeStorageFile('private', stampedTarget.relativePath, stamped.buffer);

  await db
    .update(incomingLetters)
    .set({
      originalFilePath: origTarget.relativePath,
      stampedFilePath: stampedTarget.relativePath,
      fileName: origTarget.fileName,
      updatedAt: new Date(),
    })
    .where(eq(incomingLetters.id, letter.id));

  if (letter.originalFilePath && letter.originalFilePath !== origTarget.relativePath) {
    await deleteStorageFile('private', letter.originalFilePath);
  }
  if (letter.stampedFilePath && letter.stampedFilePath !== stampedTarget.relativePath) {
    await deleteStorageFile('private', letter.stampedFilePath);
  }

  await recordAuditLog({
    logName: 'incoming_letter',
    event: 'scan_uploaded',
    description: `Mengunggah scan PDF surat masuk ${letter.agendaNumber ?? `#${letter.id}`}`,
    subjectType: 'incoming_letter',
    subjectId: letter.id,
    newValues: { fileName: origTarget.fileName },
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncIncomingLetterToBorang(id);
  return getIncomingLetterDetail(id, actor);
}

export async function streamOrDownloadIncoming(
  id: number,
  mode: 'stream' | 'download',
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  const detail = await getIncomingLetterDetail(id, actor);

  const [paths] = await db
    .select({
      originalFilePath: incomingLetters.originalFilePath,
      stampedFilePath: incomingLetters.stampedFilePath,
      fileName: incomingLetters.fileName,
    })
    .from(incomingLetters)
    .where(eq(incomingLetters.id, id))
    .limit(1);

  const relPath = paths?.stampedFilePath ?? paths?.originalFilePath;
  if (!relPath) {
    throw new NotFoundError('Berkas PDF surat masuk belum diunggah.');
  }

  const buffer = await readStorageFile('private', relPath);

  if (mode === 'download') {
    await recordAuditLog({
      logName: 'incoming_letter',
      event: 'downloaded',
      description: `Mengunduh berkas surat masuk ${detail.agendaNumber ?? `#${detail.id}`}`,
      subjectType: 'incoming_letter',
      subjectId: detail.id,
      context: {
        causerId: actor.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
  }

  return {
    buffer,
    mimeType: 'application/pdf',
    fileName: paths?.fileName ?? `surat-masuk-${detail.id}.pdf`,
  };
}

export async function deleteIncomingLetter(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  const letter = await findActiveIncomingLetterById(id);

  if (!letter) {
    throw new NotFoundError('Surat masuk tidak ditemukan.');
  }
  if (!canManageCentralLetters(actor) && letter.registeredBy !== actor.id) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk menghapus surat masuk ini.');
  }

  await db.transaction(async (tx) => {
    await assertNoActiveReplies(tx, 'incoming_letter', id);

    await tx
      .update(incomingLetters)
      .set({
        deletedAt: new Date(),
        threadUuid: null,
        updatedAt: new Date(),
      })
      .where(eq(incomingLetters.id, id));

    await cleanupSingletonThread(tx, letter.threadUuid);
  });

  await recordAuditLog({
    logName: 'incoming_letter',
    event: 'soft_deleted',
    description: `${actor.name} memindahkan surat masuk ${letter.agendaNumber ?? `#${letter.id}`} — ${letter.subject} ke Tempat Sampah`,
    subjectType: 'incoming_letter',
    subjectId: letter.id,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncIncomingLetterToBorang(id);
}

export async function restoreIncomingLetter(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<IncomingLetterDetail> {
  if (!canRestoreIncomingLetter(actor)) {
    throw new ForbiddenError('Anda tidak memiliki izin memulihkan surat masuk dari Tempat Sampah.');
  }

  const letter = await findIncomingLetterByIdIncludingTrashed(id);
  if (!letter) {
    throw new NotFoundError('Surat masuk tidak ditemukan.');
  }
  if (letter.deletedAt === null) {
    throw new BadRequestError('Surat masuk ini sudah aktif dan tidak berada di Tempat Sampah.');
  }

  // Cek potensi konflik partial unique index pada agendaNumber aktif
  if (letter.agendaNumber) {
    const [conflict] = await db
      .select({ id: incomingLetters.id })
      .from(incomingLetters)
      .where(
        and(
          eq(incomingLetters.agendaNumber, letter.agendaNumber),
          isNull(incomingLetters.deletedAt),
        ),
      )
      .limit(1);
    if (conflict) {
      throw new ConflictError(
        `Nomor agenda '${letter.agendaNumber}' sudah digunakan oleh surat masuk aktif lain sehingga tidak dapat dipulihkan.`,
      );
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(incomingLetters)
      .set({
        deletedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(incomingLetters.id, id));

    if (
      letter.replyToLetterType &&
      letter.replyToLetterId &&
      (letter.replyToLetterType === 'incoming_letter' ||
        letter.replyToLetterType === 'outgoing_letter')
    ) {
      try {
        await validateCorrespondenceLink(
          tx,
          'incoming_letter',
          id,
          letter.replyToLetterType,
          letter.replyToLetterId,
        );
        await syncThreadOnSaved(tx, 'incoming_letter', id);
      } catch {
        // Jika surat induk sudah dihapus/tidak aktif lagi, bersihkan referensi agar pemulihan tetap sukses
        await tx
          .update(incomingLetters)
          .set({
            replyToLetterType: null,
            replyToLetterId: null,
            relationType: null,
            threadUuid: null,
          })
          .where(eq(incomingLetters.id, id));
      }
    }
  });

  await recordAuditLog({
    logName: 'incoming_letter',
    event: 'restored',
    description: `${actor.name} memulihkan surat masuk ${letter.agendaNumber ?? `#${letter.id}`} — ${letter.subject} dari Tempat Sampah`,
    subjectType: 'incoming_letter',
    subjectId: letter.id,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncIncomingLetterToBorang(id);
  return getIncomingLetterDetail(id, actor);
}

export async function forceDeleteIncomingLetter(
  id: number,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  if (!canForceDeleteIncomingLetter(actor)) {
    throw new ForbiddenError('Anda tidak memiliki izin menghapus permanen surat masuk.');
  }

  const letter = await findIncomingLetterByIdIncludingTrashed(id);
  if (!letter) {
    throw new NotFoundError('Surat masuk tidak ditemukan.');
  }
  if (letter.deletedAt === null) {
    throw new BadRequestError(
      'Pindahkan surat masuk ke Tempat Sampah terlebih dahulu sebelum menghapus permanen.',
    );
  }

  const pathsToCheck = Array.from(
    new Set(
      [letter.originalFilePath, letter.stampedFilePath].filter((p): p is string => Boolean(p)),
    ),
  );

  await db.delete(incomingLetters).where(eq(incomingLetters.id, id));

  for (const relPath of pathsToCheck) {
    const [ref] = await db
      .select({ total: count() })
      .from(incomingLetters)
      .where(
        or(
          eq(incomingLetters.originalFilePath, relPath),
          eq(incomingLetters.stampedFilePath, relPath),
        ),
      );
    if ((ref?.total ?? 0) === 0) {
      await deleteStorageFile('private', relPath);
    }
  }

  await recordAuditLog({
    logName: 'incoming_letter',
    event: 'force_deleted',
    description: `${actor.name} menghapus permanen surat masuk ${letter.agendaNumber ?? `#${letter.id}`} — ${letter.subject}`,
    subjectType: 'incoming_letter',
    subjectId: letter.id,
    context: {
      causerId: actor.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  await syncIncomingLetterToBorang(id);
}

/**
 * Daftar kandidat penerima disposisi berjenjang diurutkan mengikuti struktur pohon unit UNIVBI
 * (`units.materialized_path`), memudahkan pemilihan akurat antara Rektor, Warek I, Warek II, Ketua Senat, Dekan, Kaprodi, dan UPT.
 */
export async function listRecipientCandidates(): Promise<RecipientCandidateItem[]> {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      positionTitle: users.positionTitle,
      unitId: users.unitId,
      unitCode: units.code,
      unitName: units.name,
      unitMaterializedPath: units.materializedPath,
      unitHeadUserId: units.headUserId,
    })
    .from(users)
    .leftJoin(units, eq(users.unitId, units.id))
    .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
    .orderBy(asc(units.materializedPath), asc(users.name));

  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      positionTitle: r.positionTitle,
      unitId: r.unitId,
      unitCode: r.unitCode,
      unitName: r.unitName,
      unitMaterializedPath: r.unitMaterializedPath,
      isUnitHead: r.unitHeadUserId === r.id,
    }))
    .sort((a, b) => {
      const pathCmp = (a.unitMaterializedPath ?? '').localeCompare(b.unitMaterializedPath ?? '');
      if (pathCmp !== 0) return pathCmp;
      if (a.isUnitHead !== b.isUnitHead) return a.isUnitHead ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}
