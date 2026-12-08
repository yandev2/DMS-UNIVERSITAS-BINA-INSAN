import crypto from 'node:crypto';
import { and, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Database } from '@dms/db';
import { incomingLetterRecipients, incomingLetters, outgoingLetters, units } from '@dms/db/schema';
import {
  CORRESPONDENCE_MAX_CHAIN_DEPTH,
  CORRESPONDENCE_MAX_THREAD_NODES,
  CORRESPONDENCE_MIN_SEARCH_LENGTH,
  type CorrespondenceLetterType,
  type CorrespondenceSearchQuery,
  type IncomingLetterStatus,
  type LetterRelationType,
  type OutgoingLetterStatus,
} from '@dms/shared';
import { db } from '../../core/db.js';
import { BadRequestError, ConflictError } from '../../core/errors/app-error.js';
import type { AuthUserContext } from '../../core/policy/access-policy.js';
import { canAccessIncomingLetter, canAccessOutgoingLetter } from './letter.policy.js';

export const CORRESPONDENCE_SEARCH_LIMIT = 15;

export interface CorrespondenceNodeRef {
  letterType: CorrespondenceLetterType;
  id: number;
}

export interface TimelineNodeSource {
  letterType: CorrespondenceLetterType;
  id: number;
  uuid: string;
  number: string | null;
  subject: string;
  counterparty: string;
  date: string;
  createdAt: Date;
  status: string;
  unitName: string;
  relationType: LetterRelationType | null;
  replyToLetterType: CorrespondenceLetterType | null;
  replyToLetterId: number | null;
}

export interface CorrespondenceTimelineItem {
  letterType: CorrespondenceLetterType;
  id: number;
  uuid: string | null;
  number: string | null;
  subject: string;
  counterparty: string;
  date: string;
  status: string;
  unitName: string;
  relationType: LetterRelationType | null;
  replyToLetterType: CorrespondenceLetterType | null;
  replyToLetterId: number | null;
  masked: boolean;
}

export interface CorrespondenceOptionItem {
  letterType: CorrespondenceLetterType;
  id: number;
  number: string | null;
  subject: string;
  counterparty: string;
  date: string;
  unitCode: string;
  status: string;
  label: string;
}

export function nodeKey(type: CorrespondenceLetterType, id: number): string {
  return `${type}:${id}`;
}

/**
 * Pure function untuk deteksi self-link, siklus (cycle), dan batas kedalaman rantai korespondensi.
 */
export function validateAncestryChainPure(
  selfKey: string | null,
  startParentKey: string,
  parentLookup: ReadonlyMap<string, string | null>,
  maxDepth = CORRESPONDENCE_MAX_CHAIN_DEPTH,
): number {
  if (selfKey !== null && selfKey === startParentKey) {
    throw new BadRequestError('Surat tidak dapat menautkan dirinya sendiri sebagai induk.');
  }

  const visited = new Set<string>();
  if (selfKey !== null) {
    visited.add(selfKey);
  }

  let currentKey: string | null = startParentKey;
  let depth = 0;

  while (currentKey !== null) {
    if (visited.has(currentKey)) {
      throw new BadRequestError(
        'Tautan korespondensi membentuk siklus (circular reference) dan ditolak.',
      );
    }
    visited.add(currentKey);
    depth += 1;

    if (depth > maxDepth) {
      throw new BadRequestError(
        `Kedalaman rantai korespondensi melebihi batas maksimal ${maxDepth} tingkat.`,
      );
    }

    currentKey = parentLookup.get(currentKey) ?? null;
  }

  return depth;
}

/**
 * Pure function untuk memformat dan menyamarkan (masking) simpul korespondensi lintas unit
 * yang tidak berhak diakses oleh actor.
 */
export function formatTimelineNode(
  node: TimelineNodeSource,
  isAccessible: boolean,
): CorrespondenceTimelineItem {
  if (isAccessible) {
    return {
      letterType: node.letterType,
      id: node.id,
      uuid: node.uuid,
      number: node.number,
      subject: node.subject,
      counterparty: node.counterparty,
      date: node.date,
      status: node.status,
      unitName: node.unitName,
      relationType: node.relationType,
      replyToLetterType: node.replyToLetterType,
      replyToLetterId: node.replyToLetterId,
      masked: false,
    };
  }

  return {
    letterType: node.letterType,
    id: node.id,
    uuid: null,
    number: 'TERBATAS',
    subject: 'Surat Terkait (Akses Terbatas Unit Lain)',
    counterparty: 'Akses Terbatas',
    date: node.date,
    status: node.status,
    unitName: 'Unit Lain',
    relationType: node.relationType,
    replyToLetterType: node.replyToLetterType,
    replyToLetterId: node.replyToLetterId,
    masked: true,
  };
}

type TxLike = Pick<Database, 'select' | 'update'>;

async function fetchNodeParentInfo(
  tx: TxLike,
  letterType: CorrespondenceLetterType,
  id: number,
): Promise<{
  id: number;
  threadUuid: string | null;
  replyToLetterType: CorrespondenceLetterType | null;
  replyToLetterId: number | null;
} | null> {
  if (letterType === 'incoming_letter') {
    const [row] = await tx
      .select({
        id: incomingLetters.id,
        threadUuid: incomingLetters.threadUuid,
        replyToLetterType: incomingLetters.replyToLetterType,
        replyToLetterId: incomingLetters.replyToLetterId,
      })
      .from(incomingLetters)
      .where(and(eq(incomingLetters.id, id), isNull(incomingLetters.deletedAt)))
      .limit(1);

    if (!row) return null;
    return {
      id: row.id,
      threadUuid: row.threadUuid,
      replyToLetterType: row.replyToLetterType as CorrespondenceLetterType | null,
      replyToLetterId: row.replyToLetterId,
    };
  }

  const [row] = await tx
    .select({
      id: outgoingLetters.id,
      threadUuid: outgoingLetters.threadUuid,
      replyToLetterType: outgoingLetters.replyToLetterType,
      replyToLetterId: outgoingLetters.replyToLetterId,
    })
    .from(outgoingLetters)
    .where(and(eq(outgoingLetters.id, id), isNull(outgoingLetters.deletedAt)))
    .limit(1);

  if (!row) return null;
  return {
    id: row.id,
    threadUuid: row.threadUuid,
    replyToLetterType: row.replyToLetterType as CorrespondenceLetterType | null,
    replyToLetterId: row.replyToLetterId,
  };
}

/**
 * Validasi tautan `reply_to_letter_type` + `reply_to_letter_id` sebelum disimpan.
 * Menjamin induk ada (belum dihapus), tidak self-link, bebas siklus, dan kedalaman <= 25.
 */
export async function validateCorrespondenceLink(
  tx: TxLike,
  selfType: CorrespondenceLetterType,
  selfId: number | null,
  replyToType: CorrespondenceLetterType | null | undefined,
  replyToId: number | null | undefined,
): Promise<{ parentThreadUuid: string | null }> {
  if (!replyToType && !replyToId) {
    return { parentThreadUuid: null };
  }
  if (!replyToType || !replyToId) {
    throw new BadRequestError('Jenis surat induk dan ID surat induk harus diisi bersamaan.');
  }

  const selfKeyStr = selfId !== null ? nodeKey(selfType, selfId) : null;
  const startParentKey = nodeKey(replyToType, replyToId);

  if (selfKeyStr !== null && selfKeyStr === startParentKey) {
    throw new BadRequestError('Surat tidak dapat menautkan dirinya sendiri sebagai induk.');
  }

  const firstParent = await fetchNodeParentInfo(tx, replyToType, replyToId);
  if (!firstParent) {
    throw new BadRequestError('Surat induk yang ditautkan tidak ditemukan atau sudah dihapus.');
  }

  const parentLookup = new Map<string, string | null>();
  let currType: CorrespondenceLetterType | null = replyToType;
  let currId: number | null = replyToId;
  let hops = 0;

  while (currType && currId && hops <= CORRESPONDENCE_MAX_CHAIN_DEPTH + 1) {
    const key = nodeKey(currType, currId);
    const info: Awaited<ReturnType<typeof fetchNodeParentInfo>> =
      hops === 0 ? firstParent : await fetchNodeParentInfo(tx, currType, currId);

    if (!info) {
      parentLookup.set(key, null);
      break;
    }

    const nextKey =
      info.replyToLetterType && info.replyToLetterId
        ? nodeKey(info.replyToLetterType, info.replyToLetterId)
        : null;
    parentLookup.set(key, nextKey);

    if (nextKey && parentLookup.has(nextKey)) {
      break;
    }

    currType = info.replyToLetterType;
    currId = info.replyToLetterId;
    hops += 1;
  }

  validateAncestryChainPure(
    selfKeyStr,
    startParentKey,
    parentLookup,
    CORRESPONDENCE_MAX_CHAIN_DEPTH,
  );

  return { parentThreadUuid: firstParent.threadUuid };
}

/**
 * Sinkronisasi `thread_uuid` dua arah (BFS ancestors + descendants lintas surat masuk & keluar).
 * Menggabungkan seluruh komponen terhubung dalam 1 `thread_uuid`, atau mengosongkannya jika singleton.
 */
export async function syncThreadOnSaved(
  tx: TxLike,
  startType: CorrespondenceLetterType,
  startId: number,
): Promise<string | null> {
  const visited = new Map<string, CorrespondenceNodeRef>();
  const queue: CorrespondenceNodeRef[] = [{ letterType: startType, id: startId }];
  let chosenThreadUuid: string | null = null;

  while (queue.length > 0 && visited.size < CORRESPONDENCE_MAX_THREAD_NODES) {
    const curr = queue.shift();
    if (!curr) break;
    const key = nodeKey(curr.letterType, curr.id);
    if (visited.has(key)) continue;

    const info = await fetchNodeParentInfo(tx, curr.letterType, curr.id);
    if (!info) continue;

    visited.set(key, curr);
    if (!chosenThreadUuid && info.threadUuid) {
      chosenThreadUuid = info.threadUuid;
    }

    // Traverse ke parent
    if (info.replyToLetterType && info.replyToLetterId) {
      const pKey = nodeKey(info.replyToLetterType, info.replyToLetterId);
      if (!visited.has(pKey)) {
        queue.push({ letterType: info.replyToLetterType, id: info.replyToLetterId });
      }
    }

    // Traverse ke children (surat masuk & surat keluar yang membalas node ini)
    const [childIncoming, childOutgoing] = await Promise.all([
      tx
        .select({ id: incomingLetters.id })
        .from(incomingLetters)
        .where(
          and(
            eq(incomingLetters.replyToLetterType, curr.letterType),
            eq(incomingLetters.replyToLetterId, curr.id),
            isNull(incomingLetters.deletedAt),
          ),
        ),
      tx
        .select({ id: outgoingLetters.id })
        .from(outgoingLetters)
        .where(
          and(
            eq(outgoingLetters.replyToLetterType, curr.letterType),
            eq(outgoingLetters.replyToLetterId, curr.id),
            isNull(outgoingLetters.deletedAt),
          ),
        ),
    ]);

    for (const c of childIncoming) {
      if (!visited.has(nodeKey('incoming_letter', c.id))) {
        queue.push({ letterType: 'incoming_letter', id: c.id });
      }
    }
    for (const c of childOutgoing) {
      if (!visited.has(nodeKey('outgoing_letter', c.id))) {
        queue.push({ letterType: 'outgoing_letter', id: c.id });
      }
    }
  }

  const incomingIds: number[] = [];
  const outgoingIds: number[] = [];
  for (const ref of visited.values()) {
    if (ref.letterType === 'incoming_letter') {
      incomingIds.push(ref.id);
    } else {
      outgoingIds.push(ref.id);
    }
  }

  const finalThreadUuid = visited.size >= 2 ? (chosenThreadUuid ?? crypto.randomUUID()) : null;

  if (incomingIds.length > 0) {
    await tx
      .update(incomingLetters)
      .set({ threadUuid: finalThreadUuid })
      .where(inArray(incomingLetters.id, incomingIds));
  }

  if (outgoingIds.length > 0) {
    await tx
      .update(outgoingLetters)
      .set({ threadUuid: finalThreadUuid })
      .where(inArray(outgoingLetters.id, outgoingIds));
  }

  return finalThreadUuid;
}

/**
 * DeletionGuard: blokir penghapusan surat bila masih ada surat balasan/tindak lanjut aktif.
 */
export async function assertNoActiveReplies(
  tx: TxLike,
  letterType: CorrespondenceLetterType,
  letterId: number,
): Promise<void> {
  const [[incReply], [outReply]] = await Promise.all([
    tx
      .select({ id: incomingLetters.id })
      .from(incomingLetters)
      .where(
        and(
          eq(incomingLetters.replyToLetterType, letterType),
          eq(incomingLetters.replyToLetterId, letterId),
          isNull(incomingLetters.deletedAt),
        ),
      )
      .limit(1),
    tx
      .select({ id: outgoingLetters.id })
      .from(outgoingLetters)
      .where(
        and(
          eq(outgoingLetters.replyToLetterType, letterType),
          eq(outgoingLetters.replyToLetterId, letterId),
          isNull(outgoingLetters.deletedAt),
        ),
      )
      .limit(1),
  ]);

  if (incReply || outReply) {
    throw new ConflictError(
      'Surat tidak dapat dihapus karena masih memiliki surat balasan atau tindak lanjut aktif dalam rantai korespondensi.',
    );
  }
}

/**
 * Membersihkan `thread_uuid` menjadi `null` apabila surat tersisa dalam thread <= 1.
 */
export async function cleanupSingletonThread(tx: TxLike, threadUuid: string | null): Promise<void> {
  if (!threadUuid) return;

  const [incRows, outRows] = await Promise.all([
    tx
      .select({ id: incomingLetters.id })
      .from(incomingLetters)
      .where(and(eq(incomingLetters.threadUuid, threadUuid), isNull(incomingLetters.deletedAt))),
    tx
      .select({ id: outgoingLetters.id })
      .from(outgoingLetters)
      .where(and(eq(outgoingLetters.threadUuid, threadUuid), isNull(outgoingLetters.deletedAt))),
  ]);

  const totalRemaining = incRows.length + outRows.length;
  if (totalRemaining <= 1) {
    if (incRows.length > 0) {
      await tx
        .update(incomingLetters)
        .set({ threadUuid: null })
        .where(
          inArray(
            incomingLetters.id,
            incRows.map((r) => r.id),
          ),
        );
    }
    if (outRows.length > 0) {
      await tx
        .update(outgoingLetters)
        .set({ threadUuid: null })
        .where(
          inArray(
            outgoingLetters.id,
            outRows.map((r) => r.id),
          ),
        );
    }
  }
}

/**
 * Mengambil linimasa rantai korespondensi (maks 100 simpul) terurut kronologis.
 * Simpul lintas unit yang tidak berhak diakses oleh actor otomatis disamarkan (masked).
 */
export async function getThreadTimeline(
  threadUuid: string | null,
  actor: AuthUserContext,
): Promise<CorrespondenceTimelineItem[]> {
  if (!threadUuid) return [];

  const [incRows, outRows] = await Promise.all([
    db
      .select({
        id: incomingLetters.id,
        uuid: incomingLetters.uuid,
        unitId: incomingLetters.unitId,
        unitName: units.name,
        unitMaterializedPath: units.materializedPath,
        registeredBy: incomingLetters.registeredBy,
        agendaNumber: incomingLetters.agendaNumber,
        subject: incomingLetters.subject,
        senderName: incomingLetters.senderName,
        receivedDate: incomingLetters.receivedDate,
        status: incomingLetters.status,
        currentStep: incomingLetters.currentStep,
        relationType: incomingLetters.relationType,
        replyToLetterType: incomingLetters.replyToLetterType,
        replyToLetterId: incomingLetters.replyToLetterId,
        createdAt: incomingLetters.createdAt,
        deletedAt: incomingLetters.deletedAt,
      })
      .from(incomingLetters)
      .innerJoin(units, eq(incomingLetters.unitId, units.id))
      .where(and(eq(incomingLetters.threadUuid, threadUuid), isNull(incomingLetters.deletedAt)))
      .limit(CORRESPONDENCE_MAX_THREAD_NODES),
    db
      .select({
        id: outgoingLetters.id,
        uuid: outgoingLetters.uuid,
        unitId: outgoingLetters.unitId,
        unitName: units.name,
        unitMaterializedPath: units.materializedPath,
        createdBy: outgoingLetters.createdBy,
        letterNumber: outgoingLetters.letterNumber,
        subject: outgoingLetters.subject,
        destinationOrganization: outgoingLetters.destinationOrganization,
        letterDate: outgoingLetters.letterDate,
        status: outgoingLetters.status,
        relationType: outgoingLetters.relationType,
        replyToLetterType: outgoingLetters.replyToLetterType,
        replyToLetterId: outgoingLetters.replyToLetterId,
        createdAt: outgoingLetters.createdAt,
        deletedAt: outgoingLetters.deletedAt,
      })
      .from(outgoingLetters)
      .innerJoin(units, eq(outgoingLetters.unitId, units.id))
      .where(and(eq(outgoingLetters.threadUuid, threadUuid), isNull(outgoingLetters.deletedAt)))
      .limit(CORRESPONDENCE_MAX_THREAD_NODES),
  ]);

  const recipientMap = new Map<
    number,
    Array<{ recipientUserId: number; stepOrder: number; status: string }>
  >();

  if (incRows.length > 0) {
    const recRows = await db
      .select({
        incomingLetterId: incomingLetterRecipients.incomingLetterId,
        recipientUserId: incomingLetterRecipients.recipientUserId,
        stepOrder: incomingLetterRecipients.stepOrder,
        status: incomingLetterRecipients.status,
      })
      .from(incomingLetterRecipients)
      .where(
        inArray(
          incomingLetterRecipients.incomingLetterId,
          incRows.map((r) => r.id),
        ),
      );

    for (const r of recRows) {
      const list = recipientMap.get(r.incomingLetterId) ?? [];
      list.push({
        recipientUserId: r.recipientUserId,
        stepOrder: r.stepOrder,
        status: r.status,
      });
      recipientMap.set(r.incomingLetterId, list);
    }
  }

  const combined: Array<{
    item: CorrespondenceTimelineItem;
    sortDate: string;
    sortCreated: number;
  }> = [];

  for (const row of incRows) {
    const accessible = canAccessIncomingLetter(actor, {
      unitId: row.unitId,
      unitMaterializedPath: row.unitMaterializedPath,
      registeredBy: row.registeredBy,
      status: row.status as IncomingLetterStatus,
      currentStep: row.currentStep,
      deletedAt: row.deletedAt,
      recipients: recipientMap.get(row.id) ?? [],
    });

    combined.push({
      sortDate: row.receivedDate,
      sortCreated: row.createdAt.getTime(),
      item: formatTimelineNode(
        {
          letterType: 'incoming_letter',
          id: row.id,
          uuid: row.uuid,
          number: row.agendaNumber,
          subject: row.subject,
          counterparty: row.senderName,
          date: row.receivedDate,
          createdAt: row.createdAt,
          status: row.status,
          unitName: row.unitName,
          relationType: row.relationType as LetterRelationType | null,
          replyToLetterType: row.replyToLetterType as CorrespondenceLetterType | null,
          replyToLetterId: row.replyToLetterId,
        },
        accessible,
      ),
    });
  }

  for (const row of outRows) {
    const accessible = canAccessOutgoingLetter(actor, {
      unitId: row.unitId,
      unitMaterializedPath: row.unitMaterializedPath,
      createdBy: row.createdBy,
      status: row.status as OutgoingLetterStatus,
      deletedAt: row.deletedAt,
    });

    combined.push({
      sortDate: row.letterDate,
      sortCreated: row.createdAt.getTime(),
      item: formatTimelineNode(
        {
          letterType: 'outgoing_letter',
          id: row.id,
          uuid: row.uuid,
          number: row.letterNumber,
          subject: row.subject,
          counterparty: row.destinationOrganization,
          date: row.letterDate,
          createdAt: row.createdAt,
          status: row.status,
          unitName: row.unitName,
          relationType: row.relationType as LetterRelationType | null,
          replyToLetterType: row.replyToLetterType as CorrespondenceLetterType | null,
          replyToLetterId: row.replyToLetterId,
        },
        accessible,
      ),
    });
  }

  combined.sort((a, b) => {
    if (a.sortDate !== b.sortDate) return a.sortDate.localeCompare(b.sortDate);
    return a.sortCreated - b.sortCreated;
  });

  return combined.slice(0, CORRESPONDENCE_MAX_THREAD_NODES).map((entry) => entry.item);
}

/**
 * Pencarian cepat surat induk korespondensi (minimal 3 karakter, batas 15 opsi, tersaring RBAC).
 */
export async function searchAccessibleCorrespondenceOptions(
  actor: AuthUserContext,
  query: CorrespondenceSearchQuery,
): Promise<CorrespondenceOptionItem[]> {
  const term = query.q.trim();
  if (term.length < CORRESPONDENCE_MIN_SEARCH_LENGTH) {
    throw new BadRequestError(
      `Kata kunci pencarian korespondensi minimal ${CORRESPONDENCE_MIN_SEARCH_LENGTH} karakter.`,
    );
  }

  const containsPattern = `%${term}%`;
  const prefixPattern = `${term}%`;

  const [incCandidates, outCandidates] = await Promise.all([
    db
      .select({
        id: incomingLetters.id,
        unitId: incomingLetters.unitId,
        unitCode: units.code,
        unitMaterializedPath: units.materializedPath,
        registeredBy: incomingLetters.registeredBy,
        agendaNumber: incomingLetters.agendaNumber,
        subject: incomingLetters.subject,
        senderName: incomingLetters.senderName,
        receivedDate: incomingLetters.receivedDate,
        status: incomingLetters.status,
        currentStep: incomingLetters.currentStep,
        createdAt: incomingLetters.createdAt,
        deletedAt: incomingLetters.deletedAt,
      })
      .from(incomingLetters)
      .innerJoin(units, eq(incomingLetters.unitId, units.id))
      .where(
        and(
          isNull(incomingLetters.deletedAt),
          or(
            ilike(incomingLetters.agendaNumber, containsPattern),
            ilike(incomingLetters.senderName, containsPattern),
            ilike(incomingLetters.subject, containsPattern),
            ilike(incomingLetters.externalLetterNumber, containsPattern),
          ),
        ),
      )
      .orderBy(desc(incomingLetters.createdAt))
      .limit(30),
    db
      .select({
        id: outgoingLetters.id,
        unitId: outgoingLetters.unitId,
        unitCode: units.code,
        unitMaterializedPath: units.materializedPath,
        createdBy: outgoingLetters.createdBy,
        letterNumber: outgoingLetters.letterNumber,
        subject: outgoingLetters.subject,
        destinationOrganization: outgoingLetters.destinationOrganization,
        letterDate: outgoingLetters.letterDate,
        status: outgoingLetters.status,
        createdAt: outgoingLetters.createdAt,
        deletedAt: outgoingLetters.deletedAt,
      })
      .from(outgoingLetters)
      .innerJoin(units, eq(outgoingLetters.unitId, units.id))
      .where(
        and(
          isNull(outgoingLetters.deletedAt),
          or(
            ilike(outgoingLetters.letterNumber, containsPattern),
            ilike(outgoingLetters.subject, containsPattern),
            ilike(outgoingLetters.destinationOrganization, containsPattern),
            sql`${outgoingLetters.permitStudentNim} ILIKE ${prefixPattern}`,
            sql`${outgoingLetters.permitRequestCode} ILIKE ${prefixPattern}`,
          ),
        ),
      )
      .orderBy(desc(outgoingLetters.createdAt))
      .limit(30),
  ]);

  const incRecipientMap = new Map<
    number,
    Array<{ recipientUserId: number; stepOrder: number; status: string }>
  >();

  if (incCandidates.length > 0) {
    const recRows = await db
      .select({
        incomingLetterId: incomingLetterRecipients.incomingLetterId,
        recipientUserId: incomingLetterRecipients.recipientUserId,
        stepOrder: incomingLetterRecipients.stepOrder,
        status: incomingLetterRecipients.status,
      })
      .from(incomingLetterRecipients)
      .where(
        inArray(
          incomingLetterRecipients.incomingLetterId,
          incCandidates.map((r) => r.id),
        ),
      );
    for (const r of recRows) {
      const list = incRecipientMap.get(r.incomingLetterId) ?? [];
      list.push({
        recipientUserId: r.recipientUserId,
        stepOrder: r.stepOrder,
        status: r.status,
      });
      incRecipientMap.set(r.incomingLetterId, list);
    }
  }

  const options: Array<{ item: CorrespondenceOptionItem; sortTs: number }> = [];

  for (const row of incCandidates) {
    if (query.excludeType === 'incoming_letter' && query.excludeId === row.id) continue;
    const allowed = canAccessIncomingLetter(actor, {
      unitId: row.unitId,
      unitMaterializedPath: row.unitMaterializedPath,
      registeredBy: row.registeredBy,
      status: row.status as IncomingLetterStatus,
      currentStep: row.currentStep,
      deletedAt: row.deletedAt,
      recipients: incRecipientMap.get(row.id) ?? [],
    });
    if (!allowed) continue;

    options.push({
      sortTs: row.createdAt.getTime(),
      item: {
        letterType: 'incoming_letter',
        id: row.id,
        number: row.agendaNumber,
        subject: row.subject,
        counterparty: row.senderName,
        date: row.receivedDate,
        unitCode: row.unitCode,
        status: row.status,
        label: `[Surat Masuk] ${row.agendaNumber ?? `#${row.id}`} — ${row.subject} (${row.senderName})`,
      },
    });
  }

  for (const row of outCandidates) {
    if (query.excludeType === 'outgoing_letter' && query.excludeId === row.id) continue;
    const allowed = canAccessOutgoingLetter(actor, {
      unitId: row.unitId,
      unitMaterializedPath: row.unitMaterializedPath,
      createdBy: row.createdBy,
      status: row.status as OutgoingLetterStatus,
      deletedAt: row.deletedAt,
    });
    if (!allowed) continue;

    options.push({
      sortTs: row.createdAt.getTime(),
      item: {
        letterType: 'outgoing_letter',
        id: row.id,
        number: row.letterNumber,
        subject: row.subject,
        counterparty: row.destinationOrganization,
        date: row.letterDate,
        unitCode: row.unitCode,
        status: row.status,
        label: `[Surat Keluar] ${row.letterNumber ?? `Draft #${row.id}`} — ${row.subject} (${row.destinationOrganization})`,
      },
    });
  }

  options.sort((a, b) => b.sortTs - a.sortTs);
  return options.slice(0, CORRESPONDENCE_SEARCH_LIMIT).map((o) => o.item);
}
