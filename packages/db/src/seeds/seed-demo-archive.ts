import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { createDb, createDbPool } from '../client.js';
import {
  academicYears,
  accreditationCriteria,
  borangEvidenceCriterion,
  borangEvidences,
  categoryApprovalFlows,
  criterionDocument,
  criterionIncomingLetter,
  criterionOutgoingLetter,
  documentApprovals,
  documentCategories,
  documentFiles,
  documents,
  incomingLetterRecipients,
  incomingLetters,
  outgoingLetters,
  units,
  users,
} from '../schema/index.js';
import {
  SEED_ACCREDITATION_CRITERIA,
  SEED_DEMO_DOCUMENTS,
  SEED_DEMO_INCOMING_LETTERS,
  SEED_DEMO_OUTGOING_LETTERS,
} from './data/demo-archive.data.js';
import { writeGeneratedSeedFile } from './file-generator.js';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

interface DemoSeedSummary {
  criteriaInsertedOrFound: number;
  documentsCreated: number;
  documentsSkipped: number;
  incomingCreated: number;
  incomingSkipped: number;
  outgoingCreated: number;
  outgoingSkipped: number;
  filesWritten: number;
}

export async function runDemoArchiveSeed(argv: readonly string[] = []): Promise<DemoSeedSummary> {
  const allowProd = argv.includes('--allow-production');
  if (process.env['NODE_ENV'] === 'production' && !allowProd) {
    throw new Error(
      'Seeder demo ditolak pada NODE_ENV=production. Jalankan hanya di development/staging atau gunakan flag --allow-production secara sadar.',
    );
  }

  const connectionString =
    process.env['DATABASE_URL'] ?? 'postgresql://dms_user:dms_secret_dev@localhost:5432/dms_univbi';
  const pool = createDbPool(connectionString);
  const db = createDb(pool);

  const summary: DemoSeedSummary = {
    criteriaInsertedOrFound: 0,
    documentsCreated: 0,
    documentsSkipped: 0,
    incomingCreated: 0,
    incomingSkipped: 0,
    outgoingCreated: 0,
    outgoingSkipped: 0,
    filesWritten: 0,
  };

  try {
    // 1. Seed 9 Kriteria Akreditasi dasar (idempoten)
    const criterionIdByCode = new Map<string, number>();
    for (const crit of SEED_ACCREDITATION_CRITERIA) {
      await db
        .insert(accreditationCriteria)
        .values({
          code: crit.code,
          name: crit.name,
          instrumentSource: crit.instrumentSource,
          description: crit.description,
          orderIndex: crit.orderIndex,
          isActive: true,
        })
        .onConflictDoNothing({
          target: [accreditationCriteria.code, accreditationCriteria.instrumentSource],
        });

      const [existing] = await db
        .select({ id: accreditationCriteria.id })
        .from(accreditationCriteria)
        .where(
          and(
            eq(accreditationCriteria.code, crit.code),
            eq(accreditationCriteria.instrumentSource, crit.instrumentSource),
          ),
        )
        .limit(1);
      if (existing) {
        criterionIdByCode.set(crit.code, existing.id);
        summary.criteriaInsertedOrFound++;
      }
    }

    // 2. Muat referensi Unit, Kategori, Tahun Akademik, dan User
    const allUnits = await db.select().from(units);
    const unitByCode = new Map(allUnits.map((u) => [u.code, u]));

    const allCats = await db.select().from(documentCategories);
    const catBySlug = new Map(allCats.map((c) => [c.slug, c]));

    const allFlows = await db
      .select()
      .from(categoryApprovalFlows)
      .orderBy(asc(categoryApprovalFlows.stepOrder));
    const flowsByCatId = new Map<number, typeof allFlows>();
    for (const f of allFlows) {
      const list = flowsByCatId.get(f.documentCategoryId) ?? [];
      list.push(f);
      flowsByCatId.set(f.documentCategoryId, list);
    }

    const allUsers = await db.select().from(users).where(isNull(users.deletedAt));
    const userByEmail = new Map(allUsers.map((u) => [u.email.toLowerCase(), u]));

    const [activeYear] = await db
      .select({ id: academicYears.id })
      .from(academicYears)
      .where(eq(academicYears.isActive, true))
      .limit(1);
    const academicYearId = activeYear?.id ?? null;

    if (unitByCode.size === 0 || catBySlug.size === 0 || userByEmail.size === 0) {
      throw new Error(
        'Data master (unit/kategori/user) masih kosong. Jalankan `pnpm db:seed` terlebih dahulu.',
      );
    }

    const fallbackAdmin =
      userByEmail.get('riandinata@univbinainsan.ac.id') ?? Array.from(userByEmail.values())[0]!;

    // Helper sinkronisasi borang_evidences (idempoten per sourceType + sourceId)
    const upsertBorangEvidence = async (params: {
      sourceType: 'document' | 'incoming_letter' | 'outgoing_letter';
      sourceId: number;
      unitId: number;
      uploadedBy: number;
      referenceNumber: string | null;
      title: string;
      description: string | null;
      categoryLabel: string;
      originOrDestination: string | null;
      visibility: string;
      issuedDate: string;
      hasExpiry?: boolean;
      expiredDate?: string | null;
      signerName?: string | null;
      signerPosition?: string | null;
      filePath: string;
      fileExtension: string;
      fileSize: number;
      isStamped: boolean;
      isEligible: boolean;
      criterionCodes: readonly string[];
    }) => {
      const [ev] = await db
        .insert(borangEvidences)
        .values({
          sourceType: params.sourceType,
          sourceId: params.sourceId,
          unitId: params.unitId,
          academicYearId,
          uploadedBy: params.uploadedBy,
          referenceNumber: params.referenceNumber,
          title: params.title,
          description: params.description,
          categoryLabel: params.categoryLabel,
          originOrDestination: params.originOrDestination,
          visibility: params.visibility,
          issuedDate: params.issuedDate,
          hasExpiry: params.hasExpiry ?? false,
          expiredDate: params.expiredDate ?? null,
          signerName: params.signerName ?? null,
          signerPosition: params.signerPosition ?? null,
          fileDisk: 'private',
          filePath: params.filePath,
          fileExtension: params.fileExtension,
          fileSize: params.fileSize,
          isStamped: params.isStamped,
          isEligible: params.isEligible,
        })
        .onConflictDoUpdate({
          target: [borangEvidences.sourceType, borangEvidences.sourceId],
          set: {
            title: params.title,
            referenceNumber: params.referenceNumber,
            filePath: params.filePath,
            fileSize: params.fileSize,
            isEligible: params.isEligible,
            updatedAt: new Date(),
          },
        })
        .returning({ id: borangEvidences.id });

      if (!ev) return;

      for (let i = 0; i < params.criterionCodes.length; i++) {
        const critId = criterionIdByCode.get(params.criterionCodes[i]!);
        if (!critId) continue;
        await db
          .insert(borangEvidenceCriterion)
          .values({
            borangEvidenceId: ev.id,
            accreditationCriterionId: critId,
            orderIndex: i + 1,
          })
          .onConflictDoNothing({
            target: [
              borangEvidenceCriterion.borangEvidenceId,
              borangEvidenceCriterion.accreditationCriterionId,
            ],
          });
      }
    };

    // 3. Seed 24 Dokumen Arsip + Berkas Fisik + Approval + Borang
    for (let idx = 0; idx < SEED_DEMO_DOCUMENTS.length; idx++) {
      const docDef = SEED_DEMO_DOCUMENTS[idx]!;
      const [existingDoc] = await db
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.slug, docDef.slug), isNull(documents.deletedAt)))
        .limit(1);

      if (existingDoc) {
        summary.documentsSkipped++;
        continue;
      }

      const unit = unitByCode.get(docDef.unitCode);
      const cat = catBySlug.get(docDef.categorySlug);
      if (!unit || !cat) {
        throw new Error(
          `Unit '${docDef.unitCode}' atau kategori '${docDef.categorySlug}' tidak ditemukan.`,
        );
      }

      const uploader = userByEmail.get(docDef.uploaderEmail.toLowerCase()) ?? fallbackAdmin;
      const signer = docDef.signerEmail
        ? (userByEmail.get(docDef.signerEmail.toLowerCase()) ?? null)
        : null;
      const flows = flowsByCatId.get(cat.id) ?? [];
      const totalSteps = flows.length;
      const currentStep =
        docDef.status === 'approved' ||
        docDef.status === 'expired' ||
        docDef.status === 'waiting_signature'
          ? totalSteps
          : docDef.status === 'pending'
            ? Math.min(1, totalSteps)
            : 0;

      const isFinalOfficial = docDef.status === 'approved' || docDef.status === 'expired';
      const approvedAt = isFinalOfficial ? new Date(`${docDef.issuedDate}T10:00:00+07:00`) : null;

      // Tulis berkas fisik valid (.pdf / .docx / .xlsx)
      const baseFileName = `${docDef.slug}.${docDef.fileExtension}`;
      const origRelPath = `seed/documents/${docDef.unitCode}/${baseFileName}`;
      const origFile = await writeGeneratedSeedFile(origRelPath, docDef.fileExtension, {
        title: docDef.title,
        referenceNumber: docDef.documentNumber ?? `DRAFT-${idx + 1}`,
        unitCode: docDef.unitCode,
        date: docDef.issuedDate,
        summary: docDef.description,
      });
      summary.filesWritten++;

      let stampedFilePath: string | null = null;
      let stampedFileHash: string | null = null;
      if (isFinalOfficial && docDef.fileExtension === 'pdf') {
        const stampedRel = `seed/documents/${docDef.unitCode}/${docDef.slug}-stamped.pdf`;
        const stampedFile = await writeGeneratedSeedFile(stampedRel, 'pdf', {
          title: `${docDef.title} [TERVERIFIKASI QR]`,
          referenceNumber: docDef.documentNumber ?? `DOC-${idx + 1}`,
          unitCode: docDef.unitCode,
          date: docDef.issuedDate,
          summary: `Disahkan oleh ${signer?.name ?? 'Pimpinan Universitas Bina Insan'}`,
        });
        stampedFilePath = stampedFile.relativePath;
        stampedFileHash = stampedFile.sha256;
        summary.filesWritten++;
      }

      const [insertedDoc] = await db
        .insert(documents)
        .values({
          title: docDef.title,
          slug: docDef.slug,
          unitId: unit.id,
          documentCategoryId: cat.id,
          academicYearId,
          uploadedBy: uploader.id,
          isManualNumber: Boolean(docDef.documentNumber),
          sequenceYear: Number(docDef.issuedDate.slice(0, 4)),
          sequenceNumber: idx + 1,
          documentNumber: docDef.documentNumber,
          visibility: docDef.visibility,
          status: docDef.status,
          currentStep,
          totalSteps,
          finalApprovedBy: isFinalOfficial ? (signer?.id ?? fallbackAdmin.id) : null,
          approvedAt,
          signerNameSnapshot: isFinalOfficial ? (signer?.name ?? null) : null,
          signerPositionSnapshot: isFinalOfficial ? (signer?.positionTitle ?? null) : null,
          isBorang: docDef.isBorang ?? false,
          requiresWetSignature: docDef.requiresWetSignature ?? cat.requiresWetSignature,
          hasExpiry: docDef.hasExpiry ?? false,
          issuedDate: docDef.issuedDate,
          expiredDate: docDef.expiredDate ?? null,
          reminderIntervals: docDef.hasExpiry ? ['h60', 'h30', 'h7'] : null,
          description: docDef.description,
          viewsCount: isFinalOfficial ? 12 + idx * 3 : idx + 1,
          downloadsCount: isFinalOfficial ? 4 + idx : 0,
        })
        .returning({ id: documents.id });

      if (!insertedDoc) continue;

      await db.insert(documentFiles).values({
        documentId: insertedDoc.id,
        uploadedBy: uploader.id,
        isPrimary: true,
        label: 'Berkas Utama',
        orderIndex: 1,
        version: 1,
        originalFileName: baseFileName,
        standardizedFileName: baseFileName,
        originalFilePath: origFile.relativePath,
        stampedFilePath,
        disk: 'private',
        mimeType: origFile.mimeType,
        fileExtension: origFile.fileExtension,
        fileSize: origFile.fileSize,
        pageCount: docDef.fileExtension === 'pdf' ? 1 : null,
        fileHashSha256: origFile.sha256,
        stampedFileHashSha256: stampedFileHash,
        isActive: true,
      });

      // Buat rekam alur persetujuan konsisten bila kategori mensyaratkan approval
      if (flows.length > 0 && docDef.status !== 'draft') {
        for (const flow of flows) {
          let stepStatus: 'waiting' | 'pending' | 'approved' | 'revision' | 'rejected' = 'waiting';
          let stepNote: string | null = null;
          let stepApprovedBy: number | null = null;
          let stepApprovedAt: Date | null = null;

          if (isFinalOfficial || docDef.status === 'waiting_signature') {
            stepStatus = 'approved';
            stepApprovedBy = signer?.id ?? fallbackAdmin.id;
            stepApprovedAt = approvedAt ?? new Date(`${docDef.issuedDate}T11:00:00+07:00`);
            stepNote = 'Disetujui sesuai prosedur tata naskah dinas.';
          } else if (docDef.status === 'pending') {
            stepStatus = flow.stepOrder === 1 ? 'pending' : 'waiting';
          } else if (docDef.status === 'revision') {
            stepStatus = flow.stepOrder === 1 ? 'revision' : 'waiting';
            if (flow.stepOrder === 1) {
              stepNote = 'Mohon lengkapi format lampiran dan redaksi sebelum diajukan ulang.';
              stepApprovedBy = userByEmail.get('trihasanah@univbinainsan.ac.id')?.id ?? null;
              stepApprovedAt = new Date(`${docDef.issuedDate}T14:00:00+07:00`);
            }
          } else if (docDef.status === 'rejected') {
            stepStatus = flow.stepOrder === 1 ? 'rejected' : 'waiting';
            if (flow.stepOrder === 1) {
              stepNote = 'Usulan belum memenuhi ketentuan anggaran periode berjalan.';
              stepApprovedBy = userByEmail.get('wakhidnurmukhils@univbinainsan.ac.id')?.id ?? null;
              stepApprovedAt = new Date(`${docDef.issuedDate}T15:00:00+07:00`);
            }
          }

          await db.insert(documentApprovals).values({
            documentId: insertedDoc.id,
            revisionRound: 1,
            stepOrder: flow.stepOrder,
            approverRole: flow.approverRole,
            targetUnitId: unit.id,
            status: stepStatus,
            approvedBy: stepApprovedBy,
            approvedAt: stepApprovedAt,
            note: stepNote,
          });
        }
      }

      // Tautan kriteria borang & sinkronisasi borang_evidences
      if (docDef.isBorang && docDef.criterionCodes && docDef.criterionCodes.length > 0) {
        for (let ci = 0; ci < docDef.criterionCodes.length; ci++) {
          const critId = criterionIdByCode.get(docDef.criterionCodes[ci]!);
          if (!critId) continue;
          await db
            .insert(criterionDocument)
            .values({
              documentId: insertedDoc.id,
              accreditationCriterionId: critId,
              orderIndex: ci + 1,
            })
            .onConflictDoNothing({
              target: [criterionDocument.documentId, criterionDocument.accreditationCriterionId],
            });
        }

        await upsertBorangEvidence({
          sourceType: 'document',
          sourceId: insertedDoc.id,
          unitId: unit.id,
          uploadedBy: uploader.id,
          referenceNumber: docDef.documentNumber,
          title: docDef.title,
          description: docDef.description,
          categoryLabel: cat.name,
          originOrDestination: unit.name,
          visibility: docDef.visibility,
          issuedDate: docDef.issuedDate,
          hasExpiry: docDef.hasExpiry,
          expiredDate: docDef.expiredDate,
          signerName: signer?.name ?? null,
          signerPosition: signer?.positionTitle ?? null,
          filePath: stampedFilePath ?? origFile.relativePath,
          fileExtension: origFile.fileExtension,
          fileSize: origFile.fileSize,
          isStamped: Boolean(stampedFilePath),
          isEligible: docDef.status === 'approved',
          criterionCodes: docDef.criterionCodes,
        });
      }

      summary.documentsCreated++;
    }

    // 4. Seed 16 Surat Masuk + Disposisi Berjenjang + File PDF Valid
    const incomingByAgenda = new Map<string, { id: number; threadUuid: string | null }>();
    for (let idx = 0; idx < SEED_DEMO_INCOMING_LETTERS.length; idx++) {
      const incDef = SEED_DEMO_INCOMING_LETTERS[idx]!;
      const [existingInc] = await db
        .select({ id: incomingLetters.id, threadUuid: incomingLetters.threadUuid })
        .from(incomingLetters)
        .where(
          and(
            eq(incomingLetters.agendaNumber, incDef.agendaNumber),
            isNull(incomingLetters.deletedAt),
          ),
        )
        .limit(1);

      if (existingInc) {
        incomingByAgenda.set(incDef.agendaNumber, existingInc);
        summary.incomingSkipped++;
        continue;
      }

      const unit = unitByCode.get(incDef.unitCode);
      if (!unit) throw new Error(`Unit '${incDef.unitCode}' tidak ditemukan.`);
      const registrar = userByEmail.get(incDef.registeredByEmail.toLowerCase()) ?? fallbackAdmin;

      const fileName = `surat-masuk-${String(idx + 1).padStart(2, '0')}.pdf`;
      const relPath = `seed/letters/incoming/${fileName}`;
      const pdfFile = await writeGeneratedSeedFile(relPath, 'pdf', {
        title: incDef.subject,
        referenceNumber: `${incDef.agendaNumber} (Asal: ${incDef.externalLetterNumber})`,
        unitCode: incDef.unitCode,
        date: incDef.receivedDate,
        summary: `Pengirim: ${incDef.senderName} — ${incDef.summary}`,
      });
      summary.filesWritten++;

      const totalSteps = incDef.recipients.length;
      const activeStep =
        incDef.status === 'completed'
          ? totalSteps
          : Math.min(Math.max(incDef.activeStepOrder ?? 1, 1), totalSteps);

      const [insertedInc] = await db
        .insert(incomingLetters)
        .values({
          unitId: unit.id,
          academicYearId,
          registeredBy: registrar.id,
          senderName: incDef.senderName,
          externalLetterNumber: incDef.externalLetterNumber,
          externalLetterDate: incDef.externalLetterDate,
          receivedDate: incDef.receivedDate,
          agendaNumber: incDef.agendaNumber,
          sequenceYear: Number(incDef.receivedDate.slice(0, 4)),
          sequenceNumber: idx + 1,
          subject: incDef.subject,
          summary: incDef.summary,
          priority: incDef.priority,
          status: incDef.status,
          currentStep: activeStep,
          totalSteps,
          isBorang: incDef.isBorang ?? false,
          originalFilePath: pdfFile.relativePath,
          stampedFilePath: pdfFile.relativePath,
          fileName,
        })
        .returning({ id: incomingLetters.id, threadUuid: incomingLetters.threadUuid });

      if (!insertedInc) continue;
      incomingByAgenda.set(incDef.agendaNumber, insertedInc);

      const baseTime = new Date(`${incDef.receivedDate}T09:00:00+07:00`);
      for (let stepIdx = 0; stepIdx < incDef.recipients.length; stepIdx++) {
        const recDef = incDef.recipients[stepIdx]!;
        const stepOrder = stepIdx + 1;
        const recipientUser = userByEmail.get(recDef.email.toLowerCase()) ?? fallbackAdmin;

        const recStatus: 'read' | 'unread' | 'waiting' =
          incDef.status === 'completed' || stepOrder < activeStep
            ? 'read'
            : stepOrder === activeStep
              ? 'unread'
              : 'waiting';

        const notifiedAt =
          recStatus !== 'waiting' ? new Date(baseTime.getTime() + stepOrder * 3600_000) : null;
        const readAt =
          recStatus === 'read' ? new Date(baseTime.getTime() + (stepOrder + 1) * 3600_000) : null;

        await db.insert(incomingLetterRecipients).values({
          incomingLetterId: insertedInc.id,
          stepOrder,
          recipientUserId: recipientUser.id,
          targetUnitId: recipientUser.unitId,
          recipientPositionSnapshot: recipientUser.positionTitle,
          instructionNote: recDef.instructionNote,
          dispositionNote:
            recStatus === 'read'
              ? (recDef.dispositionNote ?? 'Diterima dan ditindaklanjuti.')
              : null,
          status: recStatus,
          notifiedAt,
          openedAt: readAt,
          readAt,
        });
      }

      if (incDef.isBorang && incDef.criterionCodes && incDef.criterionCodes.length > 0) {
        for (let ci = 0; ci < incDef.criterionCodes.length; ci++) {
          const critId = criterionIdByCode.get(incDef.criterionCodes[ci]!);
          if (!critId) continue;
          await db
            .insert(criterionIncomingLetter)
            .values({
              incomingLetterId: insertedInc.id,
              accreditationCriterionId: critId,
              orderIndex: ci + 1,
            })
            .onConflictDoNothing({
              target: [
                criterionIncomingLetter.incomingLetterId,
                criterionIncomingLetter.accreditationCriterionId,
              ],
            });
        }

        await upsertBorangEvidence({
          sourceType: 'incoming_letter',
          sourceId: insertedInc.id,
          unitId: unit.id,
          uploadedBy: registrar.id,
          referenceNumber: incDef.agendaNumber,
          title: incDef.subject,
          description: incDef.summary,
          categoryLabel: 'Surat Masuk',
          originOrDestination: incDef.senderName,
          visibility: incDef.priority === 'rahasia' ? 'confidential' : 'internal',
          issuedDate: incDef.receivedDate,
          filePath: pdfFile.relativePath,
          fileExtension: 'pdf',
          fileSize: pdfFile.fileSize,
          isStamped: true,
          isEligible: true,
          criterionCodes: incDef.criterionCodes,
        });
      }

      summary.incomingCreated++;
    }

    // 5. Seed 16 Surat Keluar + 4 Rantai Korespondensi + File PDF/DOCX Valid
    for (let idx = 0; idx < SEED_DEMO_OUTGOING_LETTERS.length; idx++) {
      const outDef = SEED_DEMO_OUTGOING_LETTERS[idx]!;
      const [existingOut] = await db
        .select({ id: outgoingLetters.id })
        .from(outgoingLetters)
        .where(
          outDef.letterNumber
            ? and(
                eq(outgoingLetters.letterNumber, outDef.letterNumber),
                isNull(outgoingLetters.deletedAt),
              )
            : and(
                eq(outgoingLetters.subject, outDef.subject),
                eq(outgoingLetters.letterDate, outDef.letterDate),
                isNull(outgoingLetters.deletedAt),
              ),
        )
        .limit(1);

      if (existingOut) {
        summary.outgoingSkipped++;
        continue;
      }

      const unit = unitByCode.get(outDef.unitCode);
      if (!unit) throw new Error(`Unit '${outDef.unitCode}' tidak ditemukan.`);
      const creator = userByEmail.get(outDef.createdByEmail.toLowerCase()) ?? fallbackAdmin;
      const reviewer = outDef.reviewedByEmail
        ? (userByEmail.get(outDef.reviewedByEmail.toLowerCase()) ?? null)
        : null;

      const fileName = `${outDef.seedKey}.${outDef.fileExtension}`;
      const relPath = `seed/letters/outgoing/${fileName}`;
      const mainFile = await writeGeneratedSeedFile(relPath, outDef.fileExtension, {
        title: outDef.subject,
        referenceNumber: outDef.letterNumber ?? `DRAFT-${outDef.seedKey.toUpperCase()}`,
        unitCode: outDef.unitCode,
        date: outDef.letterDate,
        summary: `Tujuan: ${outDef.destinationOrganization} — ${outDef.description}`,
      });
      summary.filesWritten++;

      // Untuk surat keluar published berformat .docx, sediakan juga versi PDF stamped agar preview & download Word sama-sama berjalan!
      let stampedPath: string | null = null;
      if (outDef.status === 'published') {
        if (outDef.fileExtension === 'pdf') {
          stampedPath = mainFile.relativePath;
        } else {
          const stampedPdf = await writeGeneratedSeedFile(
            `seed/letters/outgoing/${outDef.seedKey}-published.pdf`,
            'pdf',
            {
              title: `${outDef.subject} [TERBIT RESMI]`,
              referenceNumber: outDef.letterNumber ?? outDef.seedKey,
              unitCode: outDef.unitCode,
              date: outDef.letterDate,
              summary: `Tujuan: ${outDef.destinationOrganization}`,
            },
          );
          stampedPath = stampedPdf.relativePath;
          summary.filesWritten++;
        }
      }

      // Sinkronisasi thread korespondensi dua arah jika membalas surat masuk
      let threadUuid: string | null = null;
      let replyToLetterType: 'incoming_letter' | null = null;
      let replyToLetterId: number | null = null;
      let relationType: string | null = null;

      if (outDef.replyToIncomingAgendaNumber) {
        const parentInc = incomingByAgenda.get(outDef.replyToIncomingAgendaNumber);
        if (parentInc) {
          threadUuid = parentInc.threadUuid ?? crypto.randomUUID();
          replyToLetterType = 'incoming_letter';
          replyToLetterId = parentInc.id;
          relationType = outDef.relationType ?? 'reply';

          if (!parentInc.threadUuid) {
            await db
              .update(incomingLetters)
              .set({ threadUuid, updatedAt: new Date() })
              .where(eq(incomingLetters.id, parentInc.id));
            parentInc.threadUuid = threadUuid;
          }
        }
      }

      const reviewedAt = reviewer ? new Date(`${outDef.letterDate}T13:00:00+07:00`) : null;
      const [insertedOut] = await db
        .insert(outgoingLetters)
        .values({
          unitId: unit.id,
          academicYearId,
          threadUuid,
          replyToLetterType,
          replyToLetterId,
          relationType,
          isBorang: outDef.isBorang ?? false,
          createdBy: creator.id,
          reviewedBy: reviewer?.id ?? null,
          finalScanUploadedBy:
            outDef.status === 'published' && outDef.requiresWetSignature ? creator.id : null,
          destinationOrganization: outDef.destinationOrganization,
          subject: outDef.subject,
          description: outDef.description,
          letterDate: outDef.letterDate,
          letterNumber: outDef.letterNumber,
          sequenceYear: outDef.letterNumber ? Number(outDef.letterDate.slice(0, 4)) : null,
          sequenceNumber: outDef.letterNumber ? idx + 1 : null,
          status: outDef.status,
          requiresWetSignature: outDef.requiresWetSignature,
          reviewNote: outDef.reviewNote ?? null,
          reviewedAt,
          finalScanUploadedAt:
            outDef.status === 'published' && outDef.requiresWetSignature
              ? new Date(`${outDef.letterDate}T15:30:00+07:00`)
              : null,
          originalFilePath: mainFile.relativePath,
          stampedFilePath: stampedPath,
          fileName,
        })
        .returning({ id: outgoingLetters.id });

      if (!insertedOut) continue;

      if (outDef.isBorang && outDef.criterionCodes && outDef.criterionCodes.length > 0) {
        for (let ci = 0; ci < outDef.criterionCodes.length; ci++) {
          const critId = criterionIdByCode.get(outDef.criterionCodes[ci]!);
          if (!critId) continue;
          await db
            .insert(criterionOutgoingLetter)
            .values({
              outgoingLetterId: insertedOut.id,
              accreditationCriterionId: critId,
              orderIndex: ci + 1,
            })
            .onConflictDoNothing({
              target: [
                criterionOutgoingLetter.outgoingLetterId,
                criterionOutgoingLetter.accreditationCriterionId,
              ],
            });
        }

        await upsertBorangEvidence({
          sourceType: 'outgoing_letter',
          sourceId: insertedOut.id,
          unitId: unit.id,
          uploadedBy: creator.id,
          referenceNumber: outDef.letterNumber,
          title: outDef.subject,
          description: outDef.description,
          categoryLabel: 'Surat Keluar',
          originOrDestination: outDef.destinationOrganization,
          visibility: 'internal',
          issuedDate: outDef.letterDate,
          filePath: stampedPath ?? mainFile.relativePath,
          fileExtension: stampedPath ? 'pdf' : outDef.fileExtension,
          fileSize: mainFile.fileSize,
          isStamped: Boolean(stampedPath),
          isEligible: outDef.status === 'published',
          criterionCodes: outDef.criterionCodes,
        });
      }

      summary.outgoingCreated++;
    }

    console.info(
      `[DMS Demo Seed] Selesai — Kriteria: ${summary.criteriaInsertedOrFound}, Dokumen: +${summary.documentsCreated} (skip ${summary.documentsSkipped}), Surat Masuk: +${summary.incomingCreated} (skip ${summary.incomingSkipped}), Surat Keluar: +${summary.outgoingCreated} (skip ${summary.outgoingSkipped}), Berkas fisik ditulis: ${summary.filesWritten}.`,
    );

    return summary;
  } finally {
    await pool.end();
  }
}

const isDirectExecution =
  process.argv[1]?.endsWith('seed-demo-archive.ts') ||
  process.argv[1]?.endsWith('seed-demo-archive.js');

if (isDirectExecution) {
  runDemoArchiveSeed(process.argv.slice(2)).catch((err) => {
    console.error('[DMS Demo Seed] Gagal menjalankan seeder demo:', err);
    process.exit(1);
  });
}
