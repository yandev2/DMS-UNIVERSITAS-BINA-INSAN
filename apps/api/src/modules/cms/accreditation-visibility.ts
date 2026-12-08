export interface AccreditationVisibilityCandidate {
  isActive: boolean;
  deletedAt?: Date | string | null;
  accreditationGrade: string | null | undefined;
  accreditationExpiredDate: string | null | undefined;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Mengembalikan tanggal kalender hari ini dalam zona waktu WIB (`Asia/Jakarta`)
 * berformat `YYYY-MM-DD` agar perbandingan masa berlaku akreditasi tidak tergeser UTC.
 */
export function getTodayDateWib(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Menentukan apakah data akreditasi suatu unit layak ditampilkan di etalase halaman publik:
 * 1. Unit harus aktif (`isActive = true`) dan tidak dihapus (`deletedAt == null`).
 * 2. Peringkat akreditasi (`accreditationGrade`) wajib terisi (bukan kosong/spasi).
 * 3. Masa berlaku (`accreditationExpiredDate`) wajib terisi format `YYYY-MM-DD`.
 * 4. Tanggal berlaku masih aktif sampai hari ini secara inklusif (`expiredDate >= todayWib`).
 *    Jika sudah melewati tanggal berlaku (`expiredDate < todayWib`), otomatis disembunyikan.
 */
export function isAccreditationPubliclyVisible(
  unit: AccreditationVisibilityCandidate,
  now: Date = new Date(),
): boolean {
  if (!unit.isActive || unit.deletedAt != null) {
    return false;
  }

  const grade = unit.accreditationGrade?.trim() ?? '';
  if (grade.length === 0) {
    return false;
  }

  const expiredDate = unit.accreditationExpiredDate?.trim() ?? '';
  if (!ISO_DATE_PATTERN.test(expiredDate)) {
    return false;
  }

  const todayWib = getTodayDateWib(now);
  return expiredDate >= todayWib;
}
