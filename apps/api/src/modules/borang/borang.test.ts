import { describe, expect, it } from 'vitest';
import {
  evaluateAssessorWindow,
  hashAssessorPasscode,
  isHashedAssessorPasscode,
  signAssessorSessionToken,
  verifyAssessorPasscode,
  verifyAssessorSessionToken,
} from './assessor-portal.service.js';
import {
  isDocumentEligibleForBorang,
  isIncomingLetterEligibleForBorang,
  isOutgoingLetterEligibleForBorang,
} from './borang-sync.service.js';

describe('Borang Eligibility & Assessor Portal Guards', () => {
  it('menolak dokumen confidential dan dokumen belum disahkan dari kelayakan borang', () => {
    expect(
      isDocumentEligibleForBorang({
        isBorang: true,
        deletedAt: null,
        status: 'approved',
        visibility: 'internal',
        filePath: 'documents/2026/sk.pdf',
      }),
    ).toBe(true);

    expect(
      isDocumentEligibleForBorang({
        isBorang: true,
        deletedAt: null,
        status: 'approved',
        visibility: 'confidential',
        filePath: 'documents/2026/rahasia.pdf',
      }),
    ).toBe(false);

    expect(
      isDocumentEligibleForBorang({
        isBorang: true,
        deletedAt: null,
        status: 'pending',
        visibility: 'public',
        filePath: 'documents/2026/draft.pdf',
      }),
    ).toBe(false);
  });

  it('menegakkan kelayakan surat masuk (non-rahasia + ada file) & surat keluar (published + ada file)', () => {
    expect(
      isIncomingLetterEligibleForBorang({
        isBorang: true,
        deletedAt: null,
        priority: 'rahasia',
        filePath: 'letters/in.pdf',
      }),
    ).toBe(false);

    expect(
      isIncomingLetterEligibleForBorang({
        isBorang: true,
        deletedAt: null,
        priority: 'penting',
        filePath: 'letters/in.pdf',
      }),
    ).toBe(true);

    expect(
      isOutgoingLetterEligibleForBorang({
        isBorang: true,
        deletedAt: null,
        status: 'waiting_signature',
        filePath: 'letters/out.pdf',
      }),
    ).toBe(false);

    expect(
      isOutgoingLetterEligibleForBorang({
        isBorang: true,
        deletedAt: null,
        status: 'published',
        filePath: 'letters/out.pdf',
      }),
    ).toBe(true);
  });

  it('mengevaluasi jendela tanggal Portal Asesor dengan akurat (disabled, not_started, active, expired)', () => {
    expect(
      evaluateAssessorWindow(
        { isActive: false, startDate: '2026-12-01', endDate: '2026-12-31' },
        '2026-12-10',
      ).status,
    ).toBe('disabled');

    expect(
      evaluateAssessorWindow(
        { isActive: true, startDate: '2026-12-15', endDate: '2026-12-31' },
        '2026-12-10',
      ).status,
    ).toBe('not_started');

    expect(
      evaluateAssessorWindow(
        { isActive: true, startDate: '2026-12-01', endDate: '2026-12-09' },
        '2026-12-10',
      ).status,
    ).toBe('expired');

    const ok = evaluateAssessorWindow(
      { isActive: true, startDate: '2026-12-01', endDate: '2026-12-31' },
      '2026-12-10',
    );
    expect(ok.allowed).toBe(true);
    expect(ok.status).toBe('active');
  });

  it('memvalidasi token sesi passcode asesor dan otomatis mencabut sesi saat passcode diganti', () => {
    const now = Date.UTC(2026, 11, 3, 10, 0, 0);
    const token = signAssessorSessionToken(12, 'AKRED2026', now, 3600_000);

    expect(verifyAssessorSessionToken(token, 12, 'AKRED2026', now + 1000)).toBe(true);
    // Unit lain ditolak
    expect(verifyAssessorSessionToken(token, 99, 'AKRED2026', now + 1000)).toBe(false);
    // Passcode diganti -> token lama otomatis invalid
    expect(verifyAssessorSessionToken(token, 12, 'NEWPASS99', now + 1000)).toBe(false);
    // Token kedaluwarsa ditolak
    expect(verifyAssessorSessionToken(token, 12, 'AKRED2026', now + 7200_000)).toBe(false);
  });

  it('meng-hash passcode asesor dengan scrypt, memverifikasi constant-time, dan mendeteksi legacy plaintext untuk rehash', async () => {
    const hashed = await hashAssessorPasscode('AKRED-2026');
    expect(isHashedAssessorPasscode(hashed)).toBe(true);
    expect(hashed).not.toContain('AKRED-2026');

    const okHashed = await verifyAssessorPasscode(hashed, 'AKRED-2026');
    expect(okHashed).toEqual({ valid: true, needsRehash: false });

    const wrongHashed = await verifyAssessorPasscode(hashed, 'SALAH-123');
    expect(wrongHashed).toEqual({ valid: false, needsRehash: false });

    // Legacy plaintext record tetap kompatibel sambil menandai needsRehash=true
    const legacyOk = await verifyAssessorPasscode('LEGACY99', 'LEGACY99');
    expect(legacyOk).toEqual({ valid: true, needsRehash: true });
  });
});
