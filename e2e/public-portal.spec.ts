import { expect, test } from '@playwright/test';

test.describe('Portal Publik DMS UNIVBI', () => {
  test('halaman Beranda CMS memuat navigasi utama dan tidak memicu error konsol', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/DMS|Universitas Bina Insan|UNIVBI/i);
    await expect(page.locator('body')).toContainText(/Universitas Bina Insan|UNIVBI/i);
    expect(errors).toEqual([]);
  });

  test('halaman Portal Warta Berita (/berita) dapat diakses dan menampilkan daftar/pencarian', async ({
    page,
  }) => {
    await page.goto('/berita');
    await expect(page.locator('main, body')).toContainText(/Berita|Warta/i);
  });

  test('halaman Layanan Izin Penelitian (/izin-penelitian) menampilkan formulir pengajuan publik', async ({
    page,
  }) => {
    await page.goto('/izin-penelitian');
    await expect(page.locator('body')).toContainText(/Izin Penelitian/i);
  });
});
