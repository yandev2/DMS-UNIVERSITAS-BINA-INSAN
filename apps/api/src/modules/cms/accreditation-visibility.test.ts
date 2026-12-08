import { describe, expect, it } from 'vitest';
import { getTodayDateWib, isAccreditationPubliclyVisible } from './accreditation-visibility.js';

describe('Accreditation Public Showcase Visibility Rules', () => {
  const wibNoonDec6 = new Date('2026-12-06T05:00:00Z'); // 2026-12-06 12:00 WIB

  it('menghitung tanggal WIB secara akurat melintasi batas tengah malam UTC', () => {
    // 2026-12-06 17:30 UTC == 2026-12-07 00:30 WIB
    expect(getTodayDateWib(new Date('2026-12-06T17:30:00Z'))).toBe('2026-12-07');
    // 2026-12-06 16:59 UTC == 2026-12-06 23:59 WIB
    expect(getTodayDateWib(new Date('2026-12-06T16:59:00Z'))).toBe('2026-12-06');
  });

  it('menampilkan unit jika peringkat diisi dan tanggal masih berlaku di masa depan', () => {
    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: true,
          deletedAt: null,
          accreditationGrade: 'Baik Sekali',
          accreditationExpiredDate: '2028-10-15',
        },
        wibNoonDec6,
      ),
    ).toBe(true);
  });

  it('tetap menampilkan unit pada hari terakhir masa berlaku (inklusif sampai hari ini WIB)', () => {
    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: true,
          deletedAt: null,
          accreditationGrade: 'Unggul',
          accreditationExpiredDate: '2026-12-06',
        },
        wibNoonDec6,
      ),
    ).toBe(true);
  });

  it('menyembunyikan unit jika masa berlaku sudah kedaluwarsa (termasuk lewat tengah malam WIB)', () => {
    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: true,
          deletedAt: null,
          accreditationGrade: 'Unggul',
          accreditationExpiredDate: '2026-12-05',
        },
        wibNoonDec6,
      ),
    ).toBe(false);

    // 2026-12-06 17:30 UTC == 2026-12-07 00:30 WIB -> 2026-12-06 sudah expired!
    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: true,
          deletedAt: null,
          accreditationGrade: 'Unggul',
          accreditationExpiredDate: '2026-12-06',
        },
        new Date('2026-12-06T17:30:00Z'),
      ),
    ).toBe(false);
  });

  it('menyembunyikan unit jika peringkat kosong, tanggal kosong, nonaktif, atau terhapus', () => {
    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: true,
          deletedAt: null,
          accreditationGrade: '   ',
          accreditationExpiredDate: '2029-01-01',
        },
        wibNoonDec6,
      ),
    ).toBe(false);

    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: true,
          deletedAt: null,
          accreditationGrade: 'Baik',
          accreditationExpiredDate: null,
        },
        wibNoonDec6,
      ),
    ).toBe(false);

    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: false,
          deletedAt: null,
          accreditationGrade: 'Unggul',
          accreditationExpiredDate: '2029-01-01',
        },
        wibNoonDec6,
      ),
    ).toBe(false);

    expect(
      isAccreditationPubliclyVisible(
        {
          isActive: true,
          deletedAt: new Date(),
          accreditationGrade: 'Unggul',
          accreditationExpiredDate: '2029-01-01',
        },
        wibNoonDec6,
      ),
    ).toBe(false);
  });
});
