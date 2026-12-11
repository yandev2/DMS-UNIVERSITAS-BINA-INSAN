import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { documents, notifications, reminderLogs, users } from '@dms/db/schema';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import { db } from '../../core/db.js';
import { cleanupStaleBackupUploadDirs } from '../../core/files/storage.js';
import { getJakartaDateIso } from '../borang/assessor-portal.service.js';
import { cleanupExpiredBulkExports } from '../exports/export.service.js';

export type ExpiryReminderBucket = 'expired' | 'h7' | 'h30' | 'h60' | null;

/**
 * Pure helper untuk menentukan bucket pengingat kedaluwarsa (H-60, H-30, H-7, Expired).
 */
export function classifyExpiryInterval(
  expiredDateIso: string,
  todayIso: string,
): ExpiryReminderBucket {
  const expTs = Date.parse(`${expiredDateIso}T00:00:00Z`);
  const todayTs = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(expTs) || Number.isNaN(todayTs)) return null;

  const diffDays = Math.floor((expTs - todayTs) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return 'expired';
  if (diffDays <= 7) return 'h7';
  if (diffDays <= 30) return 'h30';
  if (diffDays <= 60) return 'h60';
  return null;
}

/**
 * Job Scheduler 07:00 WIB harian:
 * Memeriksa dokumen kedaluwarsa (H-60, H-30, H-7, Expired), memperbarui status `expired`,
 * serta mencatat `reminder_logs` secara idempoten (partial unique index anti-duplikasi).
 */
export async function runExpiryRemindersJob(): Promise<{
  checkedDocuments: number;
  markedExpired: number;
  remindersSent: number;
}> {
  const todayIso = getJakartaDateIso();
  const rows = await db
    .select({
      id: documents.id,
      title: documents.title,
      documentNumber: documents.documentNumber,
      expiredDate: documents.expiredDate,
      uploadedBy: documents.uploadedBy,
      uploaderEmail: users.email,
    })
    .from(documents)
    .innerJoin(users, eq(documents.uploadedBy, users.id))
    .where(
      and(
        eq(documents.status, 'approved'),
        eq(documents.hasExpiry, true),
        isNotNull(documents.expiredDate),
        isNull(documents.deletedAt),
      ),
    );

  let markedExpired = 0;
  let remindersSent = 0;

  for (const doc of rows) {
    if (!doc.expiredDate) continue;
    const bucket = classifyExpiryInterval(doc.expiredDate, todayIso);
    if (!bucket) continue;

    if (bucket === 'expired') {
      await db
        .update(documents)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(eq(documents.id, doc.id));
      markedExpired++;
    }

    // Anti-duplikasi berdasarkan partial unique index (documentId, recipientEmail, intervalType, expiredDateSnapshot, isSuccess=true)
    const [existing] = await db
      .select({ id: reminderLogs.id })
      .from(reminderLogs)
      .where(
        and(
          eq(reminderLogs.documentId, doc.id),
          eq(reminderLogs.recipientEmail, doc.uploaderEmail),
          eq(reminderLogs.intervalType, bucket),
          eq(reminderLogs.expiredDateSnapshot, doc.expiredDate),
          eq(reminderLogs.isSuccess, true),
        ),
      )
      .limit(1);

    if (existing) continue;

    const now = new Date();
    await db.insert(reminderLogs).values({
      documentId: doc.id,
      recipientUserId: doc.uploadedBy,
      recipientEmail: doc.uploaderEmail,
      intervalType: bucket,
      sentDate: todayIso,
      expiredDateSnapshot: doc.expiredDate,
      sentAt: now,
      isSuccess: true,
    });

    await db.insert(notifications).values({
      type: 'document_expiry_reminder',
      notifiableType: 'User',
      notifiableId: doc.uploadedBy,
      data: {
        documentId: doc.id,
        title: doc.title,
        documentNumber: doc.documentNumber,
        intervalType: bucket,
        expiredDate: doc.expiredDate,
      },
    });
    remindersSent++;
  }

  await recordAuditLog({
    logName: 'scheduler',
    event: 'expiry_reminders_ran',
    description: `Scheduler 07:00 WIB selesai: memeriksa ${rows.length} dokumen, ${markedExpired} kedaluwarsa, ${remindersSent} pengingat terkirim.`,
    newValues: { checkedDocuments: rows.length, markedExpired, remindersSent },
  });

  return { checkedDocuments: rows.length, markedExpired, remindersSent };
}

/**
 * Job Scheduler 02:00 WIB harian: menandai berkas ekspor > 24 jam sebagai kadaluarsa (mengunci akses unduh).
 */
export async function runCleanupExportsJob() {
  const [res, cleanedUploadDirs] = await Promise.all([
    cleanupExpiredBulkExports(),
    cleanupStaleBackupUploadDirs().catch(() => 0),
  ]);
  const summary = { ...res, cleanedUploadDirs };
  await recordAuditLog({
    logName: 'scheduler',
    event: 'cleanup_exports_ran',
    description: `Scheduler 02:00 WIB menandai ${res.markedExpired} entri ekspor kadaluarsa & membersihkan ${cleanedUploadDirs} sesi unggah backup terbengkalai.`,
    newValues: summary,
  });
  return summary;
}
