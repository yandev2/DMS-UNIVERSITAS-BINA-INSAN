import path from 'node:path';
import { ZipArchive } from 'archiver';
import ExcelJS from 'exceljs';
import { and, asc, desc, eq, gte, ilike, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import {
  academicYears,
  accreditationCriteria,
  borangEvidenceCriterion,
  borangEvidences,
  bulkExports,
  documentCategories,
  documentFiles,
  documents,
  incomingLetters,
  landingPageSettings,
  notifications,
  outgoingLetters,
  units,
  users,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  sanitizeSpreadsheetCell,
  type CreateBulkExportInput,
  type ExportModuleType,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { env } from '../../core/env.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../core/errors/app-error.js';
import { slugifySafe } from '../../core/files/document-naming.js';
import {
  deleteStorageFile,
  readStorageFile,
  resolveStoragePath,
  storageFileExists,
  writeStorageFile,
  type ManagedStorageDisk,
} from '../../core/files/storage.js';
import { logger } from '../../core/logger.js';
import {
  hasPermission,
  isSubtreeLeader,
  isSuperAdmin,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import { enqueueBulkExportJob } from '../../core/queue/bulk-export-queue.js';
import { findActiveUserByIdentifier, hydrateAuthContext } from '../../core/auth/session.js';
import { buildDocumentAccessSqlFilter } from '../documents/document.repository.js';
import { findBulkExportByUuid, findExpiredBulkExports } from './export.repository.js';
import {
  buildBorangCatalogText,
  buildBorangExcelBuffer,
  buildDocumentsExcelBuffer,
  buildIncomingLettersExcelBuffer,
  buildOutgoingLettersExcelBuffer,
  buildStandardCatalogText,
  type BorangExportRowItem,
  type BorangUnitPortalRow,
  type DocumentExportRowItem,
  type IncomingLetterExportRowItem,
  type OutgoingLetterExportRowItem,
} from './borang-export.helper.js';

export const SYNC_EXCEL_ROW_THRESHOLD = 250;
export const SYNC_ZIP_FILE_THRESHOLD = 30;
export const BULK_EXPORT_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam

function assertCanAccessExportCenter(actor: AuthUserContext): void {
  if (
    isSuperAdmin(actor) ||
    hasPermission(actor, PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP) ||
    hasPermission(actor, PERMISSIONS.DOCUMENT_EXPORT_EXCEL)
  ) {
    return;
  }
  throw new ForbiddenError(
    'Halaman Ekspor & Unduh Massal hanya untuk Super Admin atau Staf Pusat Data.',
  );
}

function assertExportPermission(
  actor: AuthUserContext,
  moduleType: ExportModuleType,
  format: 'xlsx' | 'zip',
): void {
  assertCanAccessExportCenter(actor);
  if (isSuperAdmin(actor)) return;

  if (format === 'zip') {
    if (moduleType === 'borang' && hasPermission(actor, PERMISSIONS.BORANG_DOWNLOAD_BULK_ZIP)) {
      return;
    }
    if (hasPermission(actor, PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP)) return;
    throw new ForbiddenError('Anda tidak memiliki izin ekspor arsip massal ZIP.');
  }

  const permMap: Record<ExportModuleType, string> = {
    documents: PERMISSIONS.DOCUMENT_EXPORT_EXCEL,
    incoming_letters: PERMISSIONS.INCOMING_LETTER_EXPORT_EXCEL,
    outgoing_letters: PERMISSIONS.OUTGOING_LETTER_EXPORT_EXCEL,
    borang: PERMISSIONS.BORANG_EXPORT_EXCEL,
  };
  if (
    hasPermission(actor, permMap[moduleType]) ||
    hasPermission(actor, PERMISSIONS.DOCUMENT_EXPORT_EXCEL) ||
    hasPermission(actor, PERMISSIONS.ARCHIVE_BULK_EXPORT_ZIP)
  ) {
    return;
  }
  throw new ForbiddenError(`Anda tidak memiliki izin ekspor Excel pada modul ${moduleType}.`);
}

function buildUnitScopeCondition(
  actor: AuthUserContext,
  unitIdCol:
    | typeof documents.unitId
    | typeof incomingLetters.unitId
    | typeof outgoingLetters.unitId
    | typeof borangEvidences.unitId,
): SQL | undefined {
  if (
    isSuperAdmin(actor) ||
    hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL) ||
    hasPermission(actor, PERMISSIONS.LETTER_MANAGE_CENTRAL)
  ) {
    return undefined;
  }
  if (isSubtreeLeader(actor) && actor.unitMaterializedPath) {
    return or(
      eq(units.materializedPath, actor.unitMaterializedPath),
      sql`${units.materializedPath} LIKE ${`${actor.unitMaterializedPath}.%`}`,
    );
  }
  if (actor.unitId !== null) {
    return eq(unitIdCol, actor.unitId);
  }
  return sql`FALSE`;
}

async function getCmsUniversityName(): Promise<string> {
  const [row] = await db
    .select({ universityName: landingPageSettings.universityName })
    .from(landingPageSettings)
    .orderBy(asc(landingPageSettings.id))
    .limit(1);
  return row?.universityName?.trim() || 'Universitas Bina Insan';
}

/**
 * Membangun buffer Excel (.xlsx) aman yang selalu membersihkan setiap sel melalui `SpreadsheetSanitizer`.
 */
export async function buildSanitizedExcelBuffer(
  sheetName: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
  options?: {
    universityName?: string;
    reportTitle?: string;
    summaryText?: string;
  },
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = options?.universityName ?? 'DMS UNIVBI';
  wb.created = new Date();

  const ws = wb.addWorksheet(sheetName.slice(0, 31));
  if (options?.universityName) {
    ws.addRow([sanitizeSpreadsheetCell(options.universityName.toUpperCase())]);
    ws.getRow(1).font = { bold: true, size: 14 };
  }
  if (options?.reportTitle) {
    ws.addRow([sanitizeSpreadsheetCell(options.reportTitle)]);
    ws.getRow(ws.rowCount).font = { bold: true, size: 11 };
  }
  if (options?.summaryText) {
    ws.addRow([sanitizeSpreadsheetCell(options.summaryText)]);
  }
  if (options?.universityName || options?.reportTitle || options?.summaryText) {
    ws.addRow([]);
  }

  const headerRow = ws.addRow(headers.map((h) => sanitizeSpreadsheetCell(h)));
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    };
  });

  for (const row of rows) {
    ws.addRow(row.map((cell) => sanitizeSpreadsheetCell(cell)));
  }

  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 8 : 26;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

async function collectExportRowsAndFiles(actor: AuthUserContext, input: CreateBulkExportInput) {
  const yearStart = input.year ? new Date(Date.UTC(input.year, 0, 1)) : undefined;
  const yearEnd = input.year ? new Date(Date.UTC(input.year + 1, 0, 1)) : undefined;

  if (input.moduleType === 'documents') {
    const conds: SQL[] = [isNull(documents.deletedAt)];
    const accessFilter = buildDocumentAccessSqlFilter(actor);
    if (accessFilter) conds.push(accessFilter);
    if (input.unitId) conds.push(eq(documents.unitId, input.unitId));
    if (input.documentCategoryId) {
      conds.push(eq(documents.documentCategoryId, input.documentCategoryId));
    }
    if (input.academicYearId) conds.push(eq(documents.academicYearId, input.academicYearId));
    if (input.status) conds.push(eq(documents.status, input.status));
    if (input.visibility) conds.push(eq(documents.visibility, input.visibility));
    if (input.isBorang !== undefined) conds.push(eq(documents.isBorang, input.isBorang));
    if (input.dateFrom) conds.push(gte(documents.issuedDate, input.dateFrom));
    if (input.dateTo) conds.push(lte(documents.issuedDate, input.dateTo));
    if (input.q) {
      const pattern = `%${input.q}%`;
      const qCond = or(ilike(documents.title, pattern), ilike(documents.documentNumber, pattern));
      if (qCond) conds.push(qCond);
    }
    if (!input.dateFrom && !input.dateTo && yearStart && yearEnd) {
      conds.push(gte(documents.createdAt, yearStart), lt(documents.createdAt, yearEnd));
    }

    const rows = await db
      .select({
        id: documents.id,
        uuid: documents.uuid,
        documentNumber: documents.documentNumber,
        title: documents.title,
        status: documents.status,
        currentStep: documents.currentStep,
        totalSteps: documents.totalSteps,
        visibility: documents.visibility,
        issuedDate: documents.issuedDate,
        hasExpiry: documents.hasExpiry,
        expiredDate: documents.expiredDate,
        requiresWetSignature: documents.requiresWetSignature,
        isBorang: documents.isBorang,
        signerNameSnapshot: documents.signerNameSnapshot,
        signerPositionSnapshot: documents.signerPositionSnapshot,
        approvedAt: documents.approvedAt,
        unitCode: units.code,
        unitName: units.name,
        categoryName: documentCategories.name,
        academicYearName: academicYears.name,
        uploaderName: users.name,
      })
      .from(documents)
      .innerJoin(units, eq(documents.unitId, units.id))
      .innerJoin(documentCategories, eq(documents.documentCategoryId, documentCategories.id))
      .innerJoin(users, eq(documents.uploadedBy, users.id))
      .leftJoin(academicYears, eq(documents.academicYearId, academicYears.id))
      .where(and(...conds))
      .orderBy(desc(documents.createdAt))
      .limit(2000);

    const files: Array<{ disk: ManagedStorageDisk; relPath: string; archiveName: string }> = [];
    const docItems: DocumentExportRowItem[] = [];
    for (const r of rows) {
      const [f] = await db
        .select({
          disk: documentFiles.disk,
          originalFilePath: documentFiles.originalFilePath,
          stampedFilePath: documentFiles.stampedFilePath,
          fileExtension: documentFiles.fileExtension,
          fileSize: documentFiles.fileSize,
        })
        .from(documentFiles)
        .where(and(eq(documentFiles.documentId, r.id), eq(documentFiles.isActive, true)))
        .limit(1);
      const rel = f?.stampedFilePath ?? f?.originalFilePath;
      if (input.format === 'zip' && rel) {
        const ext = path.extname(rel) || '.pdf';
        files.push({
          disk: (f?.disk === 'public' ? 'public' : 'private') as ManagedStorageDisk,
          relPath: rel,
          archiveName: `${r.unitCode}/${slugifySafe(r.documentNumber ?? `doc-${r.id}`, 40)}-${slugifySafe(r.title, 45)}${ext}`,
        });
      }
      docItems.push({
        ...r,
        fileExtension: f?.fileExtension ?? null,
        fileSize: f?.fileSize ?? null,
      });
    }

    return {
      headers: ['Nomor Dokumen', 'Judul', 'Unit'],
      tableRows: rows.map((r) => [
        r.documentNumber ?? '-',
        r.title,
        `[${r.unitCode}] ${r.unitName}`,
      ]),
      recordIds: rows.map((r) => r.id),
      files,
      docItems,
    };
  }

  if (input.moduleType === 'incoming_letters') {
    const conds: SQL[] = [isNull(incomingLetters.deletedAt)];
    const scope = buildUnitScopeCondition(actor, incomingLetters.unitId);
    if (scope) conds.push(scope);
    if (input.unitId) conds.push(eq(incomingLetters.unitId, input.unitId));
    if (input.status) conds.push(eq(incomingLetters.status, input.status));
    if (input.priority) conds.push(eq(incomingLetters.priority, input.priority));
    if (input.academicYearId) conds.push(eq(incomingLetters.academicYearId, input.academicYearId));
    if (input.isBorang !== undefined) conds.push(eq(incomingLetters.isBorang, input.isBorang));
    if (input.dateFrom) conds.push(gte(incomingLetters.receivedDate, input.dateFrom));
    if (input.dateTo) conds.push(lte(incomingLetters.receivedDate, input.dateTo));
    if (!input.dateFrom && !input.dateTo && input.year) {
      conds.push(
        gte(incomingLetters.receivedDate, `${input.year}-01-01`),
        lte(incomingLetters.receivedDate, `${input.year}-12-31`),
      );
    }
    if (input.q) {
      const pattern = `%${input.q}%`;
      const qCond = or(
        ilike(incomingLetters.subject, pattern),
        ilike(incomingLetters.senderName, pattern),
        ilike(incomingLetters.agendaNumber, pattern),
        ilike(incomingLetters.externalLetterNumber, pattern),
      );
      if (qCond) conds.push(qCond);
    }

    const rows = await db
      .select({
        id: incomingLetters.id,
        agendaNumber: incomingLetters.agendaNumber,
        senderName: incomingLetters.senderName,
        externalLetterNumber: incomingLetters.externalLetterNumber,
        externalLetterDate: incomingLetters.externalLetterDate,
        receivedDate: incomingLetters.receivedDate,
        subject: incomingLetters.subject,
        summary: incomingLetters.summary,
        priority: incomingLetters.priority,
        status: incomingLetters.status,
        currentStep: incomingLetters.currentStep,
        originalFilePath: incomingLetters.originalFilePath,
        stampedFilePath: incomingLetters.stampedFilePath,
        unitCode: units.code,
        unitName: units.name,
        academicYearName: academicYears.name,
        registrarName: users.name,
      })
      .from(incomingLetters)
      .innerJoin(units, eq(incomingLetters.unitId, units.id))
      .leftJoin(academicYears, eq(incomingLetters.academicYearId, academicYears.id))
      .leftJoin(users, eq(incomingLetters.registeredBy, users.id))
      .where(and(...conds))
      .orderBy(desc(incomingLetters.createdAt))
      .limit(2000);

    const incomingItems: IncomingLetterExportRowItem[] = rows.map((r) => ({
      id: r.id,
      agendaNumber: r.agendaNumber,
      receivedDate: r.receivedDate,
      externalLetterNumber: r.externalLetterNumber,
      externalLetterDate: r.externalLetterDate,
      senderName: r.senderName,
      subject: r.subject,
      summary: r.summary,
      unitCode: r.unitCode,
      unitName: r.unitName,
      academicYearName: r.academicYearName,
      priority: r.priority,
      status: r.status,
      currentStep: r.currentStep,
      registrarName: r.registrarName,
      hasFile: Boolean(r.stampedFilePath || r.originalFilePath),
    }));

    return {
      headers: ['Nomor Agenda', 'Perihal', 'Unit Tujuan'],
      tableRows: rows.map((r) => [
        r.agendaNumber ?? '-',
        r.subject,
        `[${r.unitCode}] ${r.unitName}`,
      ]),
      recordIds: rows.map((r) => r.id),
      files: rows
        .filter((r) => r.stampedFilePath || r.originalFilePath)
        .map((r) => ({
          disk: 'private' as const,
          relPath: (r.stampedFilePath ?? r.originalFilePath) as string,
          archiveName: `${r.unitCode}/${slugifySafe(r.agendaNumber ?? `sm-${r.id}`, 40)}-${slugifySafe(r.subject, 45)}.pdf`,
        })),
      incomingItems,
    };
  }

  if (input.moduleType === 'outgoing_letters') {
    const conds: SQL[] = [isNull(outgoingLetters.deletedAt)];
    const scope = buildUnitScopeCondition(actor, outgoingLetters.unitId);
    if (scope) conds.push(scope);
    if (input.unitId) conds.push(eq(outgoingLetters.unitId, input.unitId));
    if (input.status) conds.push(eq(outgoingLetters.status, input.status));
    if (input.academicYearId) conds.push(eq(outgoingLetters.academicYearId, input.academicYearId));
    if (input.isBorang !== undefined) conds.push(eq(outgoingLetters.isBorang, input.isBorang));
    if (input.dateFrom) conds.push(gte(outgoingLetters.letterDate, input.dateFrom));
    if (input.dateTo) conds.push(lte(outgoingLetters.letterDate, input.dateTo));
    if (!input.dateFrom && !input.dateTo && input.year) {
      conds.push(
        gte(outgoingLetters.letterDate, `${input.year}-01-01`),
        lte(outgoingLetters.letterDate, `${input.year}-12-31`),
      );
    }
    if (input.q) {
      const pattern = `%${input.q}%`;
      const qCond = or(
        ilike(outgoingLetters.subject, pattern),
        ilike(outgoingLetters.letterNumber, pattern),
        ilike(outgoingLetters.destinationOrganization, pattern),
      );
      if (qCond) conds.push(qCond);
    }

    const rows = await db
      .select({
        id: outgoingLetters.id,
        letterNumber: outgoingLetters.letterNumber,
        letterDate: outgoingLetters.letterDate,
        destinationOrganization: outgoingLetters.destinationOrganization,
        subject: outgoingLetters.subject,
        status: outgoingLetters.status,
        isBorang: outgoingLetters.isBorang,
        originalFilePath: outgoingLetters.originalFilePath,
        stampedFilePath: outgoingLetters.stampedFilePath,
        unitCode: units.code,
        unitName: units.name,
        academicYearName: academicYears.name,
        creatorName: users.name,
      })
      .from(outgoingLetters)
      .innerJoin(units, eq(outgoingLetters.unitId, units.id))
      .leftJoin(academicYears, eq(outgoingLetters.academicYearId, academicYears.id))
      .leftJoin(users, eq(outgoingLetters.createdBy, users.id))
      .where(and(...conds))
      .orderBy(desc(outgoingLetters.createdAt))
      .limit(2000);

    const outgoingItems: OutgoingLetterExportRowItem[] = rows.map((r) => ({
      id: r.id,
      letterNumber: r.letterNumber,
      letterDate: r.letterDate,
      destinationOrganization: r.destinationOrganization,
      subject: r.subject,
      unitCode: r.unitCode,
      unitName: r.unitName,
      academicYearName: r.academicYearName,
      status: r.status,
      isBorang: r.isBorang,
      signerNameSnapshot: null,
      signerPositionSnapshot: null,
      creatorName: r.creatorName,
      hasFile: Boolean(r.stampedFilePath || r.originalFilePath),
    }));

    return {
      headers: ['Nomor Surat', 'Perihal', 'Unit Pengusul'],
      tableRows: rows.map((r) => [
        r.letterNumber ?? '-',
        r.subject,
        `[${r.unitCode}] ${r.unitName}`,
      ]),
      recordIds: rows.map((r) => r.id),
      files: rows
        .filter((r) => r.stampedFilePath || r.originalFilePath)
        .map((r) => {
          const rel = (r.stampedFilePath ?? r.originalFilePath) as string;
          const ext = path.extname(rel) || '.pdf';
          return {
            disk: 'private' as const,
            relPath: rel,
            archiveName: `${r.unitCode}/${slugifySafe(r.letterNumber ?? `skl-${r.id}`, 40)}-${slugifySafe(r.subject, 45)}${ext}`,
          };
        }),
      outgoingItems,
    };
  }

  // borang — query lengkap 2 sheet + portal asesor + katalog
  const conds: SQL[] = [eq(borangEvidences.isEligible, true)];
  const scope = buildUnitScopeCondition(actor, borangEvidences.unitId);
  if (scope) conds.push(scope);
  if (input.unitId) conds.push(eq(borangEvidences.unitId, input.unitId));
  if (input.academicYearId) conds.push(eq(borangEvidences.academicYearId, input.academicYearId));
  if (input.accreditationInstrument) {
    conds.push(eq(units.accreditationInstrument, input.accreditationInstrument));
  }
  if (input.accreditationCriterionId) {
    conds.push(
      eq(borangEvidenceCriterion.accreditationCriterionId, input.accreditationCriterionId),
    );
  }
  if (input.sourceType) conds.push(eq(borangEvidences.sourceType, input.sourceType));
  if (input.dateFrom) conds.push(gte(borangEvidences.issuedDate, input.dateFrom));
  if (input.dateTo) conds.push(lte(borangEvidences.issuedDate, input.dateTo));
  if (!input.dateFrom && !input.dateTo && input.year) {
    conds.push(
      gte(borangEvidences.issuedDate, `${input.year}-01-01`),
      lte(borangEvidences.issuedDate, `${input.year}-12-31`),
    );
  }
  if (input.q) {
    const pattern = `%${input.q}%`;
    const qCond = or(
      ilike(borangEvidences.title, pattern),
      ilike(borangEvidences.referenceNumber, pattern),
    );
    if (qCond) conds.push(qCond);
  }

  const borangRows: BorangExportRowItem[] = await db
    .select({
      evidenceId: borangEvidences.id,
      evidenceUuid: borangEvidences.uuid,
      sourceType: borangEvidences.sourceType,
      sourceId: borangEvidences.sourceId,
      criterionCode: accreditationCriteria.code,
      criterionName: accreditationCriteria.name,
      indicatorCode: borangEvidenceCriterion.indicatorCode,
      mappingNote: borangEvidenceCriterion.note,
      categoryLabel: borangEvidences.categoryLabel,
      referenceNumber: borangEvidences.referenceNumber,
      title: borangEvidences.title,
      description: borangEvidences.description,
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      academicYearName: academicYears.name,
      issuedDate: borangEvidences.issuedDate,
      hasExpiry: borangEvidences.hasExpiry,
      expiredDate: borangEvidences.expiredDate,
      signerName: borangEvidences.signerName,
      signerPosition: borangEvidences.signerPosition,
      fileDisk: borangEvidences.fileDisk,
      filePath: borangEvidences.filePath,
      fileExtension: borangEvidences.fileExtension,
      fileSize: borangEvidences.fileSize,
      isAssessorAccessActive: units.isAssessorAccessActive,
      assessorAccessStart: units.assessorAccessStart,
      assessorAccessEnd: units.assessorAccessEnd,
      accreditationInstrument: units.accreditationInstrument,
    })
    .from(borangEvidences)
    .innerJoin(units, eq(borangEvidences.unitId, units.id))
    .innerJoin(
      borangEvidenceCriterion,
      eq(borangEvidenceCriterion.borangEvidenceId, borangEvidences.id),
    )
    .innerJoin(
      accreditationCriteria,
      eq(borangEvidenceCriterion.accreditationCriterionId, accreditationCriteria.id),
    )
    .leftJoin(academicYears, eq(borangEvidences.academicYearId, academicYears.id))
    .where(and(...conds))
    .orderBy(asc(accreditationCriteria.orderIndex), desc(borangEvidences.issuedDate))
    .limit(2000);

  const unitPortalMap = new Map<number, BorangUnitPortalRow>();
  for (const r of borangRows) {
    const existing = unitPortalMap.get(r.unitId);
    if (existing) {
      existing.totalDocs++;
    } else {
      unitPortalMap.set(r.unitId, {
        unitId: r.unitId,
        unitCode: r.unitCode,
        unitName: r.unitName,
        accreditationInstrument: r.accreditationInstrument,
        isAssessorAccessActive: r.isAssessorAccessActive,
        assessorAccessStart: r.assessorAccessStart,
        assessorAccessEnd: r.assessorAccessEnd,
        totalDocs: 1,
      });
    }
  }

  // Deduplikasi file fisik per evidenceId agar ZIP tidak menyimpan duplikat
  const seenEvidenceIds = new Set<number>();
  const borangFiles: Array<{
    disk: ManagedStorageDisk;
    relPath: string;
    archiveName: string;
    row: BorangExportRowItem;
  }> = [];

  for (const r of borangRows) {
    if (!r.filePath || seenEvidenceIds.has(r.evidenceId)) continue;
    seenEvidenceIds.add(r.evidenceId);
    const archiveName = `${slugifySafe(r.criterionCode, 20)}/${r.unitCode}/${slugifySafe(r.referenceNumber ?? `ev-${r.evidenceId}`, 35)}-${slugifySafe(r.title, 45)}.${r.fileExtension ?? 'pdf'}`;
    borangFiles.push({
      disk: (r.fileDisk === 'public' ? 'public' : 'private') as ManagedStorageDisk,
      relPath: r.filePath,
      archiveName,
      row: r,
    });
  }

  return {
    headers: ['Kriteria', 'Nomor', 'Judul', 'Kategori', 'Unit', 'Tgl Terbit'],
    tableRows: borangRows.map((r) => [
      `${r.criterionCode} — ${r.criterionName}`,
      r.referenceNumber ?? '-',
      r.title,
      r.categoryLabel,
      `[${r.unitCode}] ${r.unitName}`,
      r.issuedDate ?? '-',
    ]),
    recordIds: Array.from(new Set(borangRows.map((r) => r.evidenceId))),
    files: borangFiles.map(({ disk, relPath, archiveName }) => ({ disk, relPath, archiveName })),
    borangRows,
    borangUnitPortals: Array.from(unitPortalMap.values()),
    borangFiles,
  };
}

async function writeZipArchiveToBuffer(
  fileEntries: ReadonlyArray<{ fullPath: string; archiveName: string }>,
  bufferEntries: ReadonlyArray<{ buffer: Buffer; archiveName: string }> = [],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const archive = new ZipArchive({ zlib: { level: 6 } });
    archive.on('data', (chunk: Buffer) => chunks.push(chunk));
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', (err) => reject(err));

    for (const item of fileEntries) {
      archive.file(item.fullPath, { name: item.archiveName });
    }
    for (const bufItem of bufferEntries) {
      archive.append(bufItem.buffer, { name: bufItem.archiveName });
    }
    void archive.finalize();
  });
}

async function buildExportArtifactBuffer(
  actor: AuthUserContext,
  input: CreateBulkExportInput,
): Promise<{
  outputBuffer: Buffer;
  totalFiles: number;
  recordIds: number[];
}> {
  const universityName = await getCmsUniversityName();
  const collected = await collectExportRowsAndFiles(actor, input);

  if (input.format === 'xlsx' && collected.tableRows.length === 0) {
    throw new BadRequestError('Tidak ada data yang cocok untuk diekspor ke Excel.');
  }

  let excelBuffer: Buffer;
  if (input.moduleType === 'borang' && 'borangRows' in collected && collected.borangRows) {
    excelBuffer = await buildBorangExcelBuffer({
      universityName,
      rows: collected.borangRows,
      unitPortals: collected.borangUnitPortals ?? [],
      publicAppUrl: env.WEB_PUBLIC_URL,
    });
  } else if (input.moduleType === 'documents' && 'docItems' in collected && collected.docItems) {
    excelBuffer = await buildDocumentsExcelBuffer({
      universityName,
      requestedBy: actor.name,
      rows: collected.docItems,
      publicAppUrl: env.WEB_PUBLIC_URL,
    });
  } else if (
    input.moduleType === 'incoming_letters' &&
    'incomingItems' in collected &&
    collected.incomingItems
  ) {
    excelBuffer = await buildIncomingLettersExcelBuffer({
      universityName,
      requestedBy: actor.name,
      rows: collected.incomingItems,
    });
  } else if (
    input.moduleType === 'outgoing_letters' &&
    'outgoingItems' in collected &&
    collected.outgoingItems
  ) {
    excelBuffer = await buildOutgoingLettersExcelBuffer({
      universityName,
      requestedBy: actor.name,
      rows: collected.outgoingItems,
    });
  } else {
    excelBuffer = await buildSanitizedExcelBuffer(
      input.moduleType.toUpperCase(),
      collected.headers,
      collected.tableRows,
      { universityName },
    );
  }

  if (input.format === 'xlsx') {
    return {
      outputBuffer: excelBuffer,
      totalFiles: collected.tableRows.length,
      recordIds: collected.recordIds,
    };
  }

  // Format ZIP: Seluruh file fisik + File Excel (.xlsx) + File Katalog (.txt)
  const validEntries: Array<{ fullPath: string; archiveName: string }> = [];
  for (const f of collected.files) {
    if (await storageFileExists(f.disk, f.relPath)) {
      validEntries.push({
        fullPath: resolveStoragePath(f.disk, f.relPath),
        archiveName: f.archiveName,
      });
    }
  }

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const excelArchiveName = `REKAPITULASI-${input.moduleType.toUpperCase()}-${stamp}.xlsx`;
  const bufferEntries: Array<{ buffer: Buffer; archiveName: string }> = [
    { buffer: excelBuffer, archiveName: excelArchiveName },
  ];

  if (input.moduleType === 'borang' && 'borangFiles' in collected && collected.borangFiles) {
    const catalogTxt = buildBorangCatalogText({
      universityName,
      rows: collected.borangFiles.map((bf) => ({ ...bf.row, archivePath: bf.archiveName })),
      generatedAt: new Date(),
    });
    bufferEntries.push({
      buffer: Buffer.from(catalogTxt, 'utf-8'),
      archiveName: 'KATALOG-BUKTI-BORANG.txt',
    });
  } else {
    const catalogTxt = buildStandardCatalogText({
      universityName,
      moduleLabel: input.moduleType,
      items: validEntries.map((ve, i) => ({
        title: String(collected.tableRows[i]?.[1] ?? ve.archiveName),
        refNumber: String(collected.tableRows[i]?.[0] ?? '-'),
        unitLabel: String(collected.tableRows[i]?.[2] ?? '-'),
        archivePath: ve.archiveName,
      })),
      generatedAt: new Date(),
    });
    bufferEntries.push({
      buffer: Buffer.from(catalogTxt, 'utf-8'),
      archiveName: 'KATALOG-EKSPOR.txt',
    });
  }

  const outputBuffer = await writeZipArchiveToBuffer(validEntries, bufferEntries);
  return {
    outputBuffer,
    totalFiles: validEntries.length,
    recordIds: collected.recordIds,
  };
}

export async function processBulkExportJob(
  exportId: number,
  actorId: number,
  input: CreateBulkExportInput,
): Promise<{ status: string; totalFiles: number }> {
  try {
    const [userRow] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, actorId))
      .limit(1);
    if (!userRow) throw new NotFoundError('User pembuat ekspor tidak ditemukan.');

    const activeUser = await findActiveUserByIdentifier(userRow.email);
    if (!activeUser) throw new NotFoundError('Akun pembuat ekspor tidak aktif.');

    const actor = await hydrateAuthContext(activeUser);
    const { outputBuffer, totalFiles, recordIds } = await buildExportArtifactBuffer(actor, input);

    const [exportRow] = await db
      .select({ zipFilePath: bulkExports.zipFilePath })
      .from(bulkExports)
      .where(eq(bulkExports.id, exportId))
      .limit(1);

    const relPath = exportRow?.zipFilePath ?? `exports/ekspor-${exportId}.${input.format}`;
    await writeStorageFile('private', relPath, outputBuffer);

    await db
      .update(bulkExports)
      .set({
        recordIds,
        totalFiles,
        fileSizeBytes: outputBuffer.byteLength,
        status: 'completed',
        updatedAt: new Date(),
      })
      .where(eq(bulkExports.id, exportId));

    await db
      .insert(notifications)
      .values({
        type: 'bulk_export_completed',
        notifiableType: 'User',
        notifiableId: actorId,
        data: { exportId, moduleType: input.moduleType, format: input.format, totalFiles },
      })
      .catch(() => {});

    return { status: 'completed', totalFiles };
  } catch (err) {
    logger.error({ err, exportId }, 'Gagal memproses background bulk export');
    await db
      .update(bulkExports)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(eq(bulkExports.id, exportId));
    await db
      .insert(notifications)
      .values({
        type: 'bulk_export_failed',
        notifiableType: 'User',
        notifiableId: actorId,
        data: {
          exportId,
          moduleType: input.moduleType,
          format: input.format,
          error: err instanceof Error ? err.message : 'Gagal memproses ekspor.',
        },
      })
      .catch(() => {});
    throw err;
  }
}

export async function createBulkExport(
  input: CreateBulkExportInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  assertExportPermission(actor, input.moduleType, input.format);

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const ext = input.format === 'xlsx' ? 'xlsx' : 'zip';
  const fileName = `ekspor-${input.moduleType}-${stamp}-${Date.now()}.${ext}`;
  const relPath = `exports/${fileName}`;
  const expiresAt = new Date(Date.now() + BULK_EXPORT_TTL_MS);

  const [created] = await db
    .insert(bulkExports)
    .values({
      userId: actor.id,
      moduleType: `${input.moduleType}:${input.format}`,
      recordIds: [],
      totalFiles: 0,
      zipFileName: fileName,
      zipFilePath: relPath,
      disk: 'private',
      fileSizeBytes: 0,
      status: 'processing',
      expiresAt,
    })
    .returning();

  if (created) {
    const queuedId = await enqueueBulkExportJob({
      exportId: created.id,
      actorId: actor.id,
      input,
    });
    if (!queuedId) {
      // Fallback background non-blocking ketika Redis/Valkey tidak aktif
      setImmediate(() => {
        void processBulkExportJob(created.id, actor.id, input).catch(() => {});
      });
    }
  }

  await recordAuditLog({
    logName: 'bulk_export',
    event: 'export_queued',
    description: `${actor.name} menjadwalkan ekspor ${input.moduleType} (${ext.toUpperCase()})`,
    subjectType: 'bulk_export',
    subjectId: created?.id ?? null,
    newValues: { moduleType: input.moduleType, format: input.format, fileName },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return created;
}

export async function listBulkExports(actor: AuthUserContext) {
  assertCanAccessExportCenter(actor);
  const whereClause = isSuperAdmin(actor) ? undefined : eq(bulkExports.userId, actor.id);
  const rows = await db
    .select({
      id: bulkExports.id,
      uuid: bulkExports.uuid,
      userId: bulkExports.userId,
      userName: users.name,
      moduleType: bulkExports.moduleType,
      totalFiles: bulkExports.totalFiles,
      zipFileName: bulkExports.zipFileName,
      fileSizeBytes: bulkExports.fileSizeBytes,
      status: bulkExports.status,
      expiresAt: bulkExports.expiresAt,
      downloadedAt: bulkExports.downloadedAt,
      createdAt: bulkExports.createdAt,
    })
    .from(bulkExports)
    .innerJoin(users, eq(bulkExports.userId, users.id))
    .where(whereClause)
    .orderBy(desc(bulkExports.createdAt))
    .limit(50);

  return rows.map((r) => ({
    ...r,
    fileSizeBytes: Number(r.fileSizeBytes),
    isExpired: r.expiresAt.getTime() < Date.now(),
  }));
}

export async function downloadBulkExport(
  uuid: string,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  const row = await findBulkExportByUuid(uuid);

  if (!row) throw new NotFoundError('Berkas ekspor tidak ditemukan.');
  assertCanAccessExportCenter(actor);
  if (!isSuperAdmin(actor) && row.userId !== actor.id) {
    throw new ForbiddenError('Anda hanya dapat mengunduh berkas ekspor milik Anda sendiri.');
  }
  if (row.expiresAt.getTime() < Date.now()) {
    throw new BadRequestError('Masa berlaku tautan unduhan ekspor (24 jam) telah berakhir.');
  }
  if (!row.zipFilePath) {
    throw new NotFoundError('Berkas fisik ekspor belum tersedia.');
  }

  const buffer = await readStorageFile('private', row.zipFilePath);
  await db
    .update(bulkExports)
    .set({ downloadedAt: new Date(), updatedAt: new Date() })
    .where(eq(bulkExports.id, row.id));

  await recordAuditLog({
    logName: 'bulk_export',
    event: 'export_downloaded',
    description: `${actor.name} mengunduh berkas ekspor '${row.zipFileName}'`,
    subjectType: 'bulk_export',
    subjectId: row.id,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  const isXlsx = row.zipFileName.toLowerCase().endsWith('.xlsx');
  return {
    buffer,
    mimeType: isXlsx
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/zip',
    fileName: row.zipFileName,
  };
}

export async function deleteBulkExport(
  uuid: string,
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<void> {
  if (!isSuperAdmin(actor)) {
    throw new ForbiddenError('Hanya Super Admin yang dapat menghapus data dan berkas ekspor.');
  }

  const row = await findBulkExportByUuid(uuid);

  if (!row) {
    throw new NotFoundError('Data ekspor tidak ditemukan.');
  }

  if (row.zipFilePath) {
    await deleteStorageFile('private', row.zipFilePath);
  }

  await db.delete(bulkExports).where(eq(bulkExports.id, row.id));

  await recordAuditLog({
    logName: 'bulk_export',
    event: 'export_deleted',
    description: `${actor.name} menghapus permanen ekspor '${row.zipFileName}'`,
    subjectType: 'bulk_export',
    subjectId: row.id,
    oldValues: { zipFileName: row.zipFileName, moduleType: row.moduleType },
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
}

export async function purgeExpiredBulkExports(
  actor: AuthUserContext,
  meta: ClientMeta,
): Promise<{ deletedRows: number; deletedFiles: number }> {
  if (!isSuperAdmin(actor)) {
    throw new ForbiddenError('Hanya Super Admin yang dapat membersihkan berkas ekspor kadaluarsa.');
  }

  const now = new Date();
  const expiredRows = await findExpiredBulkExports(now);

  let deletedFiles = 0;
  for (const r of expiredRows) {
    if (r.zipFilePath) {
      await deleteStorageFile('private', r.zipFilePath);
      deletedFiles++;
    }
  }

  if (expiredRows.length > 0) {
    await db.delete(bulkExports).where(lt(bulkExports.expiresAt, now));
  }

  await recordAuditLog({
    logName: 'bulk_export',
    event: 'exports_expired_purged',
    description: `${actor.name} membersihkan ${expiredRows.length} riwayat ekspor kadaluarsa`,
    subjectType: 'bulk_export',
    subjectId: null,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return { deletedRows: expiredRows.length, deletedFiles };
}

/**
 * Opsi B: Scheduler hanya menandai status 'expired' pada berkas yang melewati 24 jam
 * (mengunci akses download) agar riwayat tetap terlihat dan penghapusan dilakukan oleh Super Admin.
 */
export async function cleanupExpiredBulkExports(): Promise<{
  markedExpired: number;
}> {
  const now = new Date();
  const updated = await db
    .update(bulkExports)
    .set({ status: 'expired', updatedAt: now })
    .where(and(lt(bulkExports.expiresAt, now), sql`${bulkExports.status} <> 'expired'`))
    .returning({ id: bulkExports.id });

  return { markedExpired: updated.length };
}
