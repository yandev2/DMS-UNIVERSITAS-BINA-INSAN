import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { Pool } from 'pg';
import type { CategoryDomain, RoleName } from '@dms/shared';
import { createDb, createDbPool } from '../client.js';
import {
  borangEvidences,
  documentCategories,
  documentFiles,
  documents,
  incomingLetters,
  outgoingLetters,
  roles,
  units,
  userHasRoles,
  users,
} from '../schema/index.js';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

// ======================== PURE MAPPING HELPERS (TESTABLE) ========================

export interface LegacyUnitMappingContext {
  title?: string | null;
  categoryName?: string | null;
  positionTitle?: string | null;
  email?: string | null;
}

const TLK_KEYWORDS = [
  'tata laksana',
  'kerjasama',
  'mou',
  'moa',
  'perjanjian',
  'sarpras',
  'sarana',
  'prasarana',
  'aset',
  'inventaris',
  'rumah tangga',
  'umum',
  'pengadaan',
  'tlk',
];

const DIRECT_LEGACY_UNIT_MAP: Record<string, string> = {
  PUSKOM: 'UPT-LABKOM',
  LABKOM: 'UPT-LABKOM',
  LPPM: 'UPT-LPPM',
  PERPUS: 'UPT-PERPUS',
  PERPUSTAKAAN: 'UPT-PERPUS',
  LKBH: 'UPT-LKBH',
  MBKM: 'UPT-MBKM',
  MARKETING: 'UPT-MKT',
  'WAREK-1': 'WAREK1',
  'WAREK-2': 'WAREK2',
  WR1: 'WAREK1',
  WR2: 'WAREK2',
  KEMAHASISWAAN: 'KMHS',
  SEKRETARIAT: 'SEKRET',
};

/**
 * Memetakan kode unit sistem Laravel lama ke kode unit resmi 33-unit DMS UNIVBI.
 * - `SDM-KEU` dipecah kontekstual menjadi `SDM` (kepegawaian/keuangan SDM) atau `TLK` (tata laksana/sarpras/kerjasama)
 * - `PUSKOM` → `UPT-LABKOM`
 * - `LPPM` → `UPT-LPPM`
 * - `PERPUS` → `UPT-PERPUS`
 */
export function mapLegacyUnitCode(
  legacyCode: string,
  context: LegacyUnitMappingContext = {},
): string {
  const normalized = legacyCode.trim().toUpperCase();
  if (!normalized) return 'REKTORAT';

  if (normalized === 'SDM-KEU' || normalized === 'SDM_KEU' || normalized === 'BAUK') {
    const haystack = [context.title, context.categoryName, context.positionTitle, context.email]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (TLK_KEYWORDS.some((kw) => haystack.includes(kw))) {
      return 'TLK';
    }
    return 'SDM';
  }

  return DIRECT_LEGACY_UNIT_MAP[normalized] ?? normalized;
}

export interface LegacyRoleMappingContext {
  unitCode?: string | null;
  email?: string | null;
  positionTitle?: string | null;
  warekOverrides?: Readonly<Record<string, 'warek_1' | 'warek_2'>>;
}

/**
 * Memetakan nama role Spatie Laravel lama ke 12 RoleName resmi DMS UNIVBI.
 * Role `warek` dipetakan ke `warek_1` atau `warek_2` berdasarkan override email, kode unit, atau jabatan.
 */
export function mapLegacyRoleName(
  legacyRole: string,
  context: LegacyRoleMappingContext = {},
): RoleName {
  const norm = legacyRole
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (norm === 'warek' || norm === 'wakil_rektor') {
    const emailKey = context.email?.trim().toLowerCase();
    if (emailKey && context.warekOverrides?.[emailKey]) {
      return context.warekOverrides[emailKey];
    }

    const unitNorm = context.unitCode?.trim().toUpperCase() ?? '';
    const posNorm = context.positionTitle?.trim().toLowerCase() ?? '';
    if (
      unitNorm === 'WAREK2' ||
      unitNorm === 'WAREK-2' ||
      unitNorm === 'SDM' ||
      unitNorm === 'TLK' ||
      posNorm.includes('wakil rektor ii') ||
      posNorm.includes('warek ii') ||
      posNorm.includes('warek 2') ||
      posNorm.includes('sdm') ||
      posNorm.includes('keuangan') ||
      posNorm.includes('tata laksana')
    ) {
      return 'warek_2';
    }
    return 'warek_1';
  }

  const directMap: Record<string, RoleName> = {
    super_admin: 'super_admin',
    superadmin: 'super_admin',
    admin: 'super_admin',
    rektor: 'rektor',
    warek_1: 'warek_1',
    warek1: 'warek_1',
    warek_2: 'warek_2',
    warek2: 'warek_2',
    ketua_senat: 'ketua_senat',
    senat: 'ketua_senat',
    ketua_spmi: 'ketua_spmi',
    spmi: 'ketua_spmi',
    staf_spmi: 'staf_spmi',
    auditor_spmi: 'staf_spmi',
    humas: 'humas',
    sekretariat: 'humas',
    dekan: 'dekan',
    kaprodi: 'kaprodi',
    ketua_prodi: 'kaprodi',
    kepala_unit: 'kepala_unit',
    kepala_biro: 'kepala_unit',
    kepala_upt: 'kepala_unit',
    kabiro: 'kepala_unit',
    kaupt: 'kepala_unit',
    staf_unit: 'staf_unit',
    staf: 'staf_unit',
    staff: 'staf_unit',
    operator: 'staf_unit',
  };

  return directMap[norm] ?? 'staf_unit';
}

export interface UnitTreeNode {
  id: number;
  code: string;
  parentId: number | null;
}

/**
 * Menghitung ulang `materialized_path` (format `REKTORAT.WAREK1.BAAK`) untuk seluruh tree unit via BFS.
 */
export function computeMaterializedPaths(nodes: readonly UnitTreeNode[]): Map<number, string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenByParent = new Map<number | null, UnitTreeNode[]>();

  for (const n of nodes) {
    const key = n.parentId !== null && byId.has(n.parentId) ? n.parentId : null;
    const list = childrenByParent.get(key) ?? [];
    list.push(n);
    childrenByParent.set(key, list);
  }

  const result = new Map<number, string>();
  const queue: Array<{ node: UnitTreeNode; prefix: string | null }> = (
    childrenByParent.get(null) ?? []
  ).map((node) => ({ node, prefix: null }));

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const matPath = current.prefix ? `${current.prefix}.${current.node.code}` : current.node.code;
    result.set(current.node.id, matPath);

    const children = childrenByParent.get(current.node.id) ?? [];
    for (const child of children) {
      queue.push({ node: child, prefix: matPath });
    }
  }

  return result;
}

/**
 * Menentukan `CategoryDomain` kategori dokumen dari nama/kode kategori bila belum diisi pada data lama.
 */
export function inferCategoryDomain(name: string, code = ''): CategoryDomain {
  const text = `${code} ${name}`.toLowerCase();

  if (text.includes('senat') || text.includes('statuta') || text.includes('pertimbangan')) {
    return 'senate_policy';
  }
  if (
    text.includes('spmi') ||
    text.includes('mutu') ||
    text.includes('ami') ||
    text.includes('borang') ||
    text.includes('akreditasi') ||
    text.includes('standar')
  ) {
    return 'quality_assurance';
  }
  if (
    text.includes('penelitian') ||
    text.includes('pengabdian') ||
    text.includes('lppm') ||
    text.includes('jurnal') ||
    text.includes('hki')
  ) {
    return 'research_community';
  }
  if (
    text.includes('kemahasiswaan') ||
    text.includes('mahasiswa') ||
    text.includes('beasiswa') ||
    text.includes('alumni') ||
    text.includes('tracer')
  ) {
    return 'student_affairs';
  }
  if (
    text.includes('sdm') ||
    text.includes('kepegawaian') ||
    text.includes('dosen') ||
    text.includes('keuangan') ||
    text.includes('anggaran') ||
    text.includes('gaji') ||
    text.includes('honor')
  ) {
    return 'hr_finance';
  }
  if (
    text.includes('kerjasama') ||
    text.includes('mou') ||
    text.includes('moa') ||
    text.includes('tata laksana') ||
    text.includes('aset') ||
    text.includes('sarpras') ||
    text.includes('hukum')
  ) {
    return 'governance_cooperation';
  }
  if (
    text.includes('akademik') ||
    text.includes('kurikulum') ||
    text.includes('rps') ||
    text.includes('jadwal') ||
    text.includes('wisuda') ||
    text.includes('yudisium') ||
    text.includes('sk mengajar') ||
    text.includes('mbkm')
  ) {
    return 'academic';
  }
  return 'general';
}

// ======================== LEGACY JSON SNAPSHOT FORMAT ========================

interface LegacyUserExport {
  email: string;
  name: string;
  unitCode?: string | null;
  positionTitle?: string | null;
  roles?: string[];
}

interface LegacySnapshotPayload {
  users?: LegacyUserExport[];
  warekOverrides?: Record<string, 'warek_1' | 'warek_2'>;
}

// ======================== POST-ETL RECONCILIATION & BORANG SYNC ========================

async function rebuildAllUnitMaterializedPaths(
  db: ReturnType<typeof createDb>,
  dryRun: boolean,
): Promise<number> {
  const allUnits = await db
    .select({
      id: units.id,
      code: units.code,
      parentId: units.parentId,
      materializedPath: units.materializedPath,
    })
    .from(units);

  const computed = computeMaterializedPaths(allUnits);
  let updated = 0;

  for (const u of allUnits) {
    const nextPath = computed.get(u.id);
    if (nextPath && nextPath !== u.materializedPath) {
      updated++;
      if (!dryRun) {
        await db
          .update(units)
          .set({ materializedPath: nextPath, updatedAt: new Date() })
          .where(eq(units.id, u.id));
      }
    }
  }
  return updated;
}

async function normalizeDocumentCategoryDomains(
  db: ReturnType<typeof createDb>,
  dryRun: boolean,
): Promise<number> {
  const cats = await db
    .select({
      id: documentCategories.id,
      code: documentCategories.code,
      name: documentCategories.name,
      domain: documentCategories.domain,
    })
    .from(documentCategories);

  let updated = 0;
  for (const cat of cats) {
    if (!cat.domain || cat.domain === 'general') {
      const inferred = inferCategoryDomain(cat.name, cat.code);
      if (inferred !== cat.domain) {
        updated++;
        if (!dryRun) {
          await db
            .update(documentCategories)
            .set({ domain: inferred, updatedAt: new Date() })
            .where(eq(documentCategories.id, cat.id));
        }
      }
    }
  }
  return updated;
}

async function syncAllBorangEvidences(
  db: ReturnType<typeof createDb>,
  dryRun: boolean,
): Promise<{ documentsSynced: number; incomingSynced: number; outgoingSynced: number }> {
  let documentsSynced = 0;
  let incomingSynced = 0;
  let outgoingSynced = 0;

  // 1. Dokumen is_borang = true & approved & bukan confidential
  const borangDocs = await db
    .select({
      id: documents.id,
      unitId: documents.unitId,
      academicYearId: documents.academicYearId,
      uploadedBy: documents.uploadedBy,
      documentNumber: documents.documentNumber,
      title: documents.title,
      description: documents.description,
      visibility: documents.visibility,
      issuedDate: documents.issuedDate,
      hasExpiry: documents.hasExpiry,
      expiredDate: documents.expiredDate,
      signerName: documents.signerNameSnapshot,
      signerPosition: documents.signerPositionSnapshot,
      categoryName: documentCategories.name,
    })
    .from(documents)
    .innerJoin(documentCategories, eq(documents.documentCategoryId, documentCategories.id))
    .where(
      and(
        isNull(documents.deletedAt),
        eq(documents.isBorang, true),
        inArray(documents.status, ['approved', 'archived']),
        ne(documents.visibility, 'confidential'),
      ),
    );

  for (const doc of borangDocs) {
    const [primaryFile] = await db
      .select({
        disk: documentFiles.disk,
        originalFilePath: documentFiles.originalFilePath,
        stampedFilePath: documentFiles.stampedFilePath,
        fileExtension: documentFiles.fileExtension,
        fileSize: documentFiles.fileSize,
      })
      .from(documentFiles)
      .where(and(eq(documentFiles.documentId, doc.id), eq(documentFiles.isActive, true)))
      .limit(1);

    const filePath = primaryFile?.stampedFilePath ?? primaryFile?.originalFilePath ?? null;
    const isEligible = Boolean(filePath);
    documentsSynced++;

    if (!dryRun) {
      await db
        .insert(borangEvidences)
        .values({
          sourceType: 'document',
          sourceId: doc.id,
          unitId: doc.unitId,
          academicYearId: doc.academicYearId,
          uploadedBy: doc.uploadedBy,
          referenceNumber: doc.documentNumber,
          title: doc.title,
          description: doc.description,
          categoryLabel: doc.categoryName,
          visibility: doc.visibility,
          issuedDate: doc.issuedDate,
          hasExpiry: doc.hasExpiry,
          expiredDate: doc.expiredDate,
          signerName: doc.signerName,
          signerPosition: doc.signerPosition,
          fileDisk: primaryFile?.disk ?? 'private',
          filePath,
          fileExtension: primaryFile?.fileExtension ?? null,
          fileSize: primaryFile?.fileSize ?? null,
          isStamped: Boolean(primaryFile?.stampedFilePath),
          isEligible,
        })
        .onConflictDoUpdate({
          target: [borangEvidences.sourceType, borangEvidences.sourceId],
          set: {
            unitId: doc.unitId,
            academicYearId: doc.academicYearId,
            referenceNumber: doc.documentNumber,
            title: doc.title,
            categoryLabel: doc.categoryName,
            filePath,
            isStamped: Boolean(primaryFile?.stampedFilePath),
            isEligible,
            updatedAt: new Date(),
          },
        });
    }
  }

  // 2. Surat Masuk is_borang = true & bukan rahasia
  const borangIn = await db
    .select()
    .from(incomingLetters)
    .where(
      and(
        isNull(incomingLetters.deletedAt),
        eq(incomingLetters.isBorang, true),
        ne(incomingLetters.priority, 'rahasia'),
      ),
    );

  for (const letter of borangIn) {
    const filePath = letter.stampedFilePath ?? letter.originalFilePath ?? null;
    incomingSynced++;

    if (!dryRun) {
      await db
        .insert(borangEvidences)
        .values({
          sourceType: 'incoming_letter',
          sourceId: letter.id,
          unitId: letter.unitId,
          academicYearId: letter.academicYearId,
          uploadedBy: letter.registeredBy,
          referenceNumber: letter.agendaNumber ?? letter.externalLetterNumber,
          title: letter.subject,
          description: letter.summary,
          categoryLabel: 'Surat Masuk',
          originOrDestination: letter.senderName,
          visibility: 'internal',
          issuedDate: letter.receivedDate,
          fileDisk: 'private',
          filePath,
          fileExtension: filePath ? path.extname(filePath).replace('.', '') : null,
          isStamped: Boolean(letter.stampedFilePath),
          isEligible: Boolean(filePath),
        })
        .onConflictDoUpdate({
          target: [borangEvidences.sourceType, borangEvidences.sourceId],
          set: {
            unitId: letter.unitId,
            referenceNumber: letter.agendaNumber ?? letter.externalLetterNumber,
            title: letter.subject,
            filePath,
            isStamped: Boolean(letter.stampedFilePath),
            isEligible: Boolean(filePath),
            updatedAt: new Date(),
          },
        });
    }
  }

  // 3. Surat Keluar is_borang = true & approved/issued
  const borangOut = await db
    .select()
    .from(outgoingLetters)
    .where(
      and(
        isNull(outgoingLetters.deletedAt),
        eq(outgoingLetters.isBorang, true),
        inArray(outgoingLetters.status, ['approved', 'issued']),
      ),
    );

  for (const letter of borangOut) {
    const filePath = letter.stampedFilePath ?? letter.originalFilePath ?? null;
    outgoingSynced++;

    if (!dryRun) {
      await db
        .insert(borangEvidences)
        .values({
          sourceType: 'outgoing_letter',
          sourceId: letter.id,
          unitId: letter.unitId,
          academicYearId: letter.academicYearId,
          uploadedBy: letter.createdBy,
          referenceNumber: letter.letterNumber,
          title: letter.subject,
          description: letter.description,
          categoryLabel: 'Surat Keluar',
          originOrDestination: letter.destinationOrganization,
          visibility: 'internal',
          issuedDate: letter.letterDate,
          fileDisk: 'private',
          filePath,
          fileExtension: filePath ? path.extname(filePath).replace('.', '') : null,
          isStamped: Boolean(letter.stampedFilePath),
          isEligible: Boolean(filePath),
        })
        .onConflictDoUpdate({
          target: [borangEvidences.sourceType, borangEvidences.sourceId],
          set: {
            unitId: letter.unitId,
            referenceNumber: letter.letterNumber,
            title: letter.subject,
            filePath,
            isStamped: Boolean(letter.stampedFilePath),
            isEligible: Boolean(filePath),
            updatedAt: new Date(),
          },
        });
    }
  }

  return { documentsSynced, incomingSynced, outgoingSynced };
}

async function applyLegacyUserMappings(
  db: ReturnType<typeof createDb>,
  legacyUsers: readonly LegacyUserExport[],
  warekOverrides: Record<string, 'warek_1' | 'warek_2'>,
  dryRun: boolean,
): Promise<{ mappedUsers: number; mappedRoles: number }> {
  const unitRows = await db.select({ id: units.id, code: units.code }).from(units);
  const roleRows = await db.select({ id: roles.id, name: roles.name }).from(roles);
  const unitIdByCode = new Map(unitRows.map((u) => [u.code.toUpperCase(), u.id]));
  const roleIdByName = new Map(roleRows.map((r) => [r.name, r.id]));

  let mappedUsers = 0;
  let mappedRoles = 0;

  for (const lu of legacyUsers) {
    const email = lu.email.trim().toLowerCase();
    const targetUnitCode = mapLegacyUnitCode(lu.unitCode ?? 'REKTORAT', {
      email,
      positionTitle: lu.positionTitle,
    });
    const targetUnitId = unitIdByCode.get(targetUnitCode) ?? null;

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!existing) continue;

    mappedUsers++;
    if (!dryRun && targetUnitId !== null) {
      await db
        .update(users)
        .set({
          unitId: targetUnitId,
          ...(lu.positionTitle ? { positionTitle: lu.positionTitle } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id));
    }

    for (const rawRole of lu.roles ?? []) {
      const targetRole = mapLegacyRoleName(rawRole, {
        unitCode: targetUnitCode,
        email,
        positionTitle: lu.positionTitle,
        warekOverrides,
      });
      const roleId = roleIdByName.get(targetRole);
      if (roleId) {
        mappedRoles++;
        if (!dryRun) {
          await db
            .insert(userHasRoles)
            .values({ userId: existing.id, roleId })
            .onConflictDoNothing();
        }
      }
    }
  }

  return { mappedUsers, mappedRoles };
}

async function readLegacyUsersFromPostgres(legacyUrl: string): Promise<LegacyUserExport[]> {
  const legacyPool = new Pool({ connectionString: legacyUrl });
  try {
    const res = await legacyPool.query<{
      email: string;
      name: string;
      unit_code: string | null;
      position_title: string | null;
      roles: string[] | null;
    }>(`
      SELECT
        u.email,
        u.name,
        un.code AS unit_code,
        u.position_title,
        COALESCE(
          (
            SELECT array_agg(r.name)
            FROM model_has_roles mhr
            JOIN roles r ON r.id = mhr.role_id
            WHERE mhr.model_id = u.id
          ),
          ARRAY[]::text[]
        ) AS roles
      FROM users u
      LEFT JOIN units un ON un.id = u.unit_id
      WHERE u.deleted_at IS NULL
    `);

    return res.rows.map((r) => ({
      email: r.email,
      name: r.name,
      unitCode: r.unit_code,
      positionTitle: r.position_title,
      roles: r.roles ?? [],
    }));
  } finally {
    await legacyPool.end();
  }
}

export async function runLegacyMigrationCli(argv: readonly string[]): Promise<void> {
  const dryRun = argv.includes('--dry-run');
  const jsonFlag = argv.find((a) => a.startsWith('--legacy-json='));
  const legacyJsonPath = jsonFlag ? jsonFlag.slice('--legacy-json='.length) : undefined;
  const legacyDbUrl = process.env['LEGACY_DATABASE_URL'];
  const targetDbUrl = process.env['DATABASE_URL'];

  if (!targetDbUrl) {
    throw new Error('DATABASE_URL tidak ditemukan di environment.');
  }

  const pool = createDbPool(targetDbUrl);
  const db = createDb(pool);

  try {
    console.log(
      `[ETL DMS UNIVBI] Memulai migrasi & rekonsiliasi pasca-ETL (${dryRun ? 'DRY-RUN' : 'LIVE'})...`,
    );

    let legacyUsers: LegacyUserExport[] = [];
    let warekOverrides: Record<string, 'warek_1' | 'warek_2'> = {};

    if (legacyJsonPath) {
      const raw = await fs.readFile(path.resolve(legacyJsonPath), 'utf8');
      const parsed = JSON.parse(raw) as LegacySnapshotPayload;
      legacyUsers = parsed.users ?? [];
      warekOverrides = parsed.warekOverrides ?? {};
      console.log(
        `[ETL] Memuat ${legacyUsers.length} pengguna dari snapshot JSON: ${legacyJsonPath}`,
      );
    } else if (legacyDbUrl) {
      legacyUsers = await readLegacyUsersFromPostgres(legacyDbUrl);
      console.log(`[ETL] Memuat ${legacyUsers.length} pengguna dari LEGACY_DATABASE_URL.`);
    } else {
      console.log(
        '[ETL] Tidak ada --legacy-json atau LEGACY_DATABASE_URL; menjalankan rekonsiliasi tree, domain kategori & sinkronisasi borang pada database target.',
      );
    }

    const userStats =
      legacyUsers.length > 0
        ? await applyLegacyUserMappings(db, legacyUsers, warekOverrides, dryRun)
        : { mappedUsers: 0, mappedRoles: 0 };

    const updatedPaths = await rebuildAllUnitMaterializedPaths(db, dryRun);
    const updatedCategories = await normalizeDocumentCategoryDomains(db, dryRun);
    const borangStats = await syncAllBorangEvidences(db, dryRun);

    const summary = {
      mode: dryRun ? 'dry_run' : 'live',
      usersRemapped: userStats.mappedUsers,
      rolesRemapped: userStats.mappedRoles,
      unitMaterializedPathsUpdated: updatedPaths,
      categoryDomainsUpdated: updatedCategories,
      borangEvidencesSynced: borangStats,
    };

    console.log('[ETL DMS UNIVBI] Selesai:', JSON.stringify(summary, null, 2));
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  runLegacyMigrationCli(process.argv.slice(2)).catch((err) => {
    console.error('[ETL DMS UNIVBI] Gagal:', err);
    process.exit(1);
  });
}
