import { z } from 'zod';

/**
 * Skema standar validasi URL search params (Pasal 7.2 & 24.3)
 * agar filter, tab, dan pencarian pada rute daftar admin selalu type-safe & shareable.
 */
export const adminListSearchSchema = z.object({
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  q: z.string().trim().max(150).optional().catch(undefined),
  status: z.string().trim().max(50).optional().catch(undefined),
  tab: z.string().trim().max(50).optional().catch(undefined),
});

export type AdminListSearch = z.infer<typeof adminListSearchSchema>;

export function parseAdminListSearch(search: Record<string, unknown>): AdminListSearch {
  const parsed = adminListSearchSchema.safeParse(search);
  return parsed.success ? parsed.data : {};
}
