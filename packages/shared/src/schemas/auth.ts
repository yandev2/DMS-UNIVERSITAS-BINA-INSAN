import { z } from 'zod';

export const MAX_USER_SHORTCUTS = 12;

export const loginSchema = z
  .object({
    /** Dapat berupa alamat Email atau NIDN / NIP pegawai */
    identifier: z.string().trim().min(3, 'Email atau NIDN/NIP wajib diisi').max(255),
    password: z
      .string()
      .min(1, 'Kata sandi wajib diisi')
      .max(128, 'Kata sandi maksimal 128 karakter'),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(255),
    email: z.string().trim().email('Format email tidak valid').max(255),
    phone: z.string().trim().max(30).nullable().optional(),
    positionTitle: z.string().trim().max(150).nullable().optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi').max(128),
    newPassword: z
      .string()
      .min(8, 'Kata sandi baru minimal 8 karakter')
      .max(128, 'Kata sandi maksimal 128 karakter'),
    confirmPassword: z.string().min(8, 'Konfirmasi kata sandi minimal 8 karakter').max(128),
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok',
    path: ['confirmPassword'],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const createShortcutSchema = z.object({
  title: z.string().trim().min(1, 'Judul pintasan wajib diisi').max(80),
  url: z
    .string()
    .trim()
    .url('URL harus valid (diawali http:// atau https://)')
    .refine((val) => /^https?:\/\//i.test(val), 'URL hanya mengizinkan protokol http atau https')
    .max(500),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export type CreateShortcutInput = z.infer<typeof createShortcutSchema>;

export const updateShortcutSchema = createShortcutSchema.partial();
export type UpdateShortcutInput = z.infer<typeof updateShortcutSchema>;

export const reorderShortcutsSchema = z.object({
  orderedIds: z.array(z.number().int().positive()).min(1).max(MAX_USER_SHORTCUTS),
});
export type ReorderShortcutsInput = z.infer<typeof reorderShortcutsSchema>;
