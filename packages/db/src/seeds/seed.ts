import path from 'node:path';
import dotenv from 'dotenv';
import { and, eq, isNull, notInArray } from 'drizzle-orm';
import { generateRandomString, hashPassword } from 'better-auth/crypto';
import { createDb, createDbPool } from '../client.js';
import {
  academicYears,
  accounts,
  categoryApprovalFlows,
  documentCategories,
  documentCategoryUnit,
  landingPageSettings,
  permissions,
  postCategories,
  roleHasPermissions,
  roles,
  units,
  userHasRoles,
  users,
} from '../schema/index.js';
import { SEED_DOCUMENT_CATEGORIES } from './data/categories.data.js';
import { buildAllPermissionDefinitions, buildSeedRoles } from './data/rbac.data.js';
import { SEED_UNITS } from './data/units.data.js';
import { SEED_EMPLOYEES } from './data/users.data.js';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const DEFAULT_POST_CATEGORIES = [
  { name: 'Berita Kampus', slug: 'berita-kampus', color: 'blue', orderIndex: 1 },
  { name: 'Pengumuman Akademik', slug: 'pengumuman-akademik', color: 'amber', orderIndex: 2 },
  {
    name: 'Kegiatan Kemahasiswaan',
    slug: 'kegiatan-kemahasiswaan',
    color: 'emerald',
    orderIndex: 3,
  },
  {
    name: 'Dokumentasi Akreditasi',
    slug: 'dokumentasi-akreditasi',
    color: 'purple',
    orderIndex: 4,
  },
  { name: 'Kerjasama & Kemitraan', slug: 'kerjasama-kemitraan', color: 'sky', orderIndex: 5 },
] as const;

export async function runSeed(): Promise<void> {
  const connectionString =
    process.env.DATABASE_URL ?? 'postgresql://dms_user:dms_secret_dev@localhost:5432/dms_univbi';
  const pool = createDbPool(connectionString);
  const db = createDb(pool);

  try {
    await db.transaction(async (tx) => {
      // 1. Seed Permissions (idempotent upsert)
      const permDefs = buildAllPermissionDefinitions();
      const permissionIdByName = new Map<string, number>();

      for (const def of permDefs) {
        const [row] = await tx
          .insert(permissions)
          .values({
            name: def.name,
            group: def.group,
            description: def.description,
          })
          .onConflictDoUpdate({
            target: permissions.name,
            set: {
              group: def.group,
              description: def.description,
              updatedAt: new Date(),
            },
          })
          .returning({ id: permissions.id, name: permissions.name });

        if (row) {
          permissionIdByName.set(row.name, row.id);
        }
      }

      // Bersihkan izin lama/hantu yang sudah tidak terdaftar pada definisi RBAC aktif
      const activePermNames = permDefs.map((d) => d.name);
      if (activePermNames.length > 0) {
        await tx.delete(permissions).where(notInArray(permissions.name, activePermNames));
      }

      // 2. Seed 12 Final Roles & Sync Role-Permission Pivot
      const roleDefs = buildSeedRoles();
      const roleIdByName = new Map<string, number>();
      for (const roleDef of roleDefs) {
        const [roleRow] = await tx
          .insert(roles)
          .values({
            name: roleDef.name,
            displayName: roleDef.displayName,
            description: roleDef.description,
            isSystem: roleDef.isSystem,
          })
          .onConflictDoUpdate({
            target: roles.name,
            set: {
              displayName: roleDef.displayName,
              description: roleDef.description,
              isSystem: roleDef.isSystem,
              updatedAt: new Date(),
            },
          })
          .returning({ id: roles.id });

        if (!roleRow) continue;
        roleIdByName.set(roleDef.name, roleRow.id);

        await tx.delete(roleHasPermissions).where(eq(roleHasPermissions.roleId, roleRow.id));

        const uniquePermIds = Array.from(
          new Set(
            roleDef.permissions
              .map((pName) => permissionIdByName.get(pName))
              .filter((id): id is number => id !== undefined),
          ),
        );

        if (uniquePermIds.length > 0) {
          await tx.insert(roleHasPermissions).values(
            uniquePermIds.map((permissionId) => ({
              roleId: roleRow.id,
              permissionId,
            })),
          );
        }
      }

      // 3. Seed 33 Official Units (topologically ordered)
      const unitIdByCode = new Map<string, number>();
      for (const unitDef of SEED_UNITS) {
        const parentId = unitDef.parentCode ? (unitIdByCode.get(unitDef.parentCode) ?? null) : null;
        const [unitRow] = await tx
          .insert(units)
          .values({
            code: unitDef.code,
            name: unitDef.name,
            type: unitDef.type,
            parentId,
            materializedPath: unitDef.materializedPath,
            primaryDomain: unitDef.primaryDomain,
            degreeLevel: unitDef.degreeLevel,
            accreditationBody: unitDef.accreditationBody,
            accreditationInstrument: unitDef.accreditationInstrument,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: units.code,
            targetWhere: isNull(units.deletedAt),
            set: {
              name: unitDef.name,
              type: unitDef.type,
              parentId,
              materializedPath: unitDef.materializedPath,
              primaryDomain: unitDef.primaryDomain,
              degreeLevel: unitDef.degreeLevel,
              accreditationBody: unitDef.accreditationBody,
              accreditationInstrument: unitDef.accreditationInstrument,
              updatedAt: new Date(),
            },
          })
          .returning({ id: units.id });

        if (unitRow) {
          unitIdByCode.set(unitDef.code, unitRow.id);
        }
      }

      // 4. Seed Document Categories + Approval Flows + Allowed Units
      for (const catDef of SEED_DOCUMENT_CATEGORIES) {
        const [catRow] = await tx
          .insert(documentCategories)
          .values({
            slug: catDef.slug,
            name: catDef.name,
            code: catDef.code,
            domain: catDef.domain,
            description: catDef.description,
            numberFormat: catDef.numberFormat,
            requiresApproval: catDef.requiresApproval,
            requiresWetSignature: catDef.requiresWetSignature,
            allowManualNumber: catDef.allowManualNumber,
            hasExpiry: catDef.hasExpiry,
            defaultVisibility: catDef.defaultVisibility,
            stampPosition: catDef.stampPosition,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: documentCategories.slug,
            set: {
              name: catDef.name,
              code: catDef.code,
              domain: catDef.domain,
              description: catDef.description,
              numberFormat: catDef.numberFormat,
              requiresApproval: catDef.requiresApproval,
              requiresWetSignature: catDef.requiresWetSignature,
              allowManualNumber: catDef.allowManualNumber,
              hasExpiry: catDef.hasExpiry,
              defaultVisibility: catDef.defaultVisibility,
              stampPosition: catDef.stampPosition,
              updatedAt: new Date(),
            },
          })
          .returning({ id: documentCategories.id });

        if (!catRow) continue;

        await tx
          .delete(categoryApprovalFlows)
          .where(eq(categoryApprovalFlows.documentCategoryId, catRow.id));

        if (catDef.flows.length > 0) {
          await tx.insert(categoryApprovalFlows).values(
            catDef.flows.map((f) => ({
              documentCategoryId: catRow.id,
              stepOrder: f.stepOrder,
              approverRole: f.approverRole,
              stepLabel: f.stepLabel,
              isMandatory: f.isMandatory,
            })),
          );
        }

        await tx
          .delete(documentCategoryUnit)
          .where(eq(documentCategoryUnit.documentCategoryId, catRow.id));

        const allowedUnitIds = catDef.unitCodes
          .map((code) => unitIdByCode.get(code))
          .filter((id): id is number => id !== undefined);

        if (allowedUnitIds.length > 0) {
          await tx.insert(documentCategoryUnit).values(
            allowedUnitIds.map((unitId) => ({
              documentCategoryId: catRow.id,
              unitId,
            })),
          );
        }
      }

      // 5. Seed Default Academic Year
      await tx
        .insert(academicYears)
        .values({
          name: '2026/2027 Ganjil',
          semester: 'ganjil',
          startDate: '2026-09-01',
          endDate: '2027-02-28',
          isActive: true,
        })
        .onConflictDoNothing({ target: academicYears.name });

      // 6. Seed Default Post Categories
      for (const pc of DEFAULT_POST_CATEGORIES) {
        await tx
          .insert(postCategories)
          .values({
            name: pc.name,
            slug: pc.slug,
            color: pc.color,
            orderIndex: pc.orderIndex,
            isActive: true,
          })
          .onConflictDoNothing({ target: postCategories.slug });
      }

      // 7. Seed Landing Page Settings Singleton
      const existingLanding = await tx
        .select({ id: landingPageSettings.id })
        .from(landingPageSettings)
        .limit(1);
      if (existingLanding.length === 0) {
        await tx.insert(landingPageSettings).values({
          universityName: 'Universitas Bina Insan',
          universityAcronym: 'UNIVBI',
          developerName: 'RIAN DINATA',
          developerEmail: 'ryanxxjr@gmail.com',
        });
      }

      // 8. Seed 68 Akun Pegawai Resmi UNIVBI (password default: "password", idempoten)
      const defaultPasswordHash = await hashPassword('password');
      for (const emp of SEED_EMPLOYEES) {
        const unitId = unitIdByCode.get(emp.unitCode) ?? null;
        const [userRow] = await tx
          .insert(users)
          .values({
            name: emp.name,
            email: emp.email.toLowerCase(),
            nidnNip: emp.nidnNip,
            positionTitle: emp.positionTitle,
            unitId,
            emailVerified: true,
            emailVerifiedAt: new Date(),
            isActive: true,
          })
          .onConflictDoUpdate({
            target: users.email,
            targetWhere: isNull(users.deletedAt),
            set: {
              name: emp.name,
              positionTitle: emp.positionTitle,
              unitId,
              updatedAt: new Date(),
            },
          })
          .returning({ id: users.id });

        if (!userRow) continue;

        const [existingAcc] = await tx
          .select({ id: accounts.id })
          .from(accounts)
          .where(and(eq(accounts.userId, userRow.id), eq(accounts.providerId, 'credential')))
          .limit(1);

        if (!existingAcc) {
          await tx.insert(accounts).values({
            id: generateRandomString(32),
            userId: userRow.id,
            accountId: String(userRow.id),
            providerId: 'credential',
            password: defaultPasswordHash,
          });
        }

        await tx.delete(userHasRoles).where(eq(userHasRoles.userId, userRow.id));
        const roleIds = emp.roles
          .map((r) => roleIdByName.get(r))
          .filter((id): id is number => id !== undefined);
        if (roleIds.length > 0) {
          await tx.insert(userHasRoles).values(
            roleIds.map((roleId) => ({
              userId: userRow.id,
              roleId,
            })),
          );
        }

        if (emp.isUnitHead && unitId !== null) {
          await tx
            .update(units)
            .set({ headUserId: userRow.id, updatedAt: new Date() })
            .where(eq(units.id, unitId));
        }
      }
    });

    console.info(
      `[DMS Seed] Berhasil: ${SEED_UNITS.length} unit, ${buildSeedRoles().length} role, ${SEED_DOCUMENT_CATEGORIES.length} kategori, ${SEED_EMPLOYEES.length} akun pegawai.`,
    );
  } finally {
    await pool.end();
  }
}

const isDirectExecution =
  process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectExecution) {
  runSeed().catch((err) => {
    console.error('[DMS Seed] Gagal menjalankan seeder:', err);
    process.exit(1);
  });
}
