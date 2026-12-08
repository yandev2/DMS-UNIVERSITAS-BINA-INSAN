import { expect, test } from '@playwright/test';

test.describe('Proteksi Autentikasi & Halaman Login', () => {
  test('rute admin mengarahkan pengguna tanpa sesi ke halaman /login', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login/);
  });

  test('halaman /login menolak kredensial salah tanpa membocorkan status akun', async ({
    page,
  }) => {
    await page.goto('/login');

    const identifierInput = page.locator('input[name="identifier"], input[type="text"]').first();
    const passwordInput = page.locator('input[type="password"]').first();
    await identifierInput.fill('tidak-ada@univbi.ac.id');
    await passwordInput.fill('KataSandiSalah123!');

    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('body')).toContainText(/salah|gagal|tidak valid/i);
  });
});
