import type { ApproverRole, CategoryDomain, StampingPosition, VisibilityLevel } from '@dms/shared';

export interface SeedCategoryFlow {
  stepOrder: number;
  approverRole: ApproverRole;
  stepLabel: string;
  isMandatory: boolean;
}

export interface SeedDocumentCategory {
  slug: string;
  name: string;
  code: string;
  domain: CategoryDomain;
  description: string;
  numberFormat: string;
  requiresApproval: boolean;
  requiresWetSignature: boolean;
  allowManualNumber: boolean;
  hasExpiry: boolean;
  defaultVisibility: VisibilityLevel;
  stampPosition: StampingPosition;
  unitCodes: readonly string[];
  flows: readonly SeedCategoryFlow[];
}

const ACADEMIC_FACULTY_PRODI_CODES = [
  'FESH',
  'FIT',
  'FITH',
  'MM',
  'MNJ',
  'AKT',
  'HKM',
  'TI',
  'RSK',
  'SI',
  'AGT',
  'IKN',
  'LAB-FITH',
] as const;

const PRODI_CODES = ['MM', 'MNJ', 'AKT', 'HKM', 'TI', 'RSK', 'SI', 'AGT', 'IKN'] as const;

const BIDANG_1_UNIT_CODES = [
  'WAREK1',
  'BAAK',
  'KMHS',
  'UPT-LPPM',
  'UPT-MBKM',
  'UPT-LABKOM',
  'UPT-PERPUS',
  'LSP',
] as const;

const BIDANG_2_UNIT_CODES = [
  'WAREK2',
  'SDM',
  'TLK',
  'UPT-MKT',
  'UPT-LKBH',
  'YPDTP',
  'PELET',
] as const;

const DEFAULT_NUMBER_FORMAT = '{seq}/UNIVBI.{unit}/{cat}/{roman_month}/{year}';

/**
 * 16 Kategori Dokumen Resmi UNIVBI — sudah memisahkan alur approval
 * secara tegas antara `warek_1`, `warek_2`, dan `ketua_senat` (tidak ada lagi role `warek` tunggal).
 */
export const SEED_DOCUMENT_CATEGORIES: readonly SeedDocumentCategory[] = [
  {
    slug: 'sk-rektor-akademik',
    name: 'SK Rektor — Bidang Akademik & Kemahasiswaan',
    code: 'SK-AKD',
    domain: 'academic',
    description:
      'Surat Keputusan Rektor terkait kurikulum, kalender akademik, mengajar, yudisium, penelitian, dan kemahasiswaan.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: true,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'warek_1',
        stepLabel: 'Verifikasi Wakil Rektor I (Bidang Akademik)',
        isMandatory: true,
      },
      {
        stepOrder: 3,
        approverRole: 'rektor',
        stepLabel: 'Pengesahan Final Rektor',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'sk-rektor-sdm-tata-laksana',
    name: 'SK Rektor — Bidang SDM, Keuangan & Tata Laksana',
    code: 'SK-SDM',
    domain: 'hr_finance',
    description:
      'Surat Keputusan Rektor terkait kepegawaian, pengangkatan/kepangkatan, keuangan, sarana-prasarana, dan tata laksana.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: true,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'warek_2',
        stepLabel: 'Verifikasi Wakil Rektor II (Bidang SDM & Tata Laksana)',
        isMandatory: true,
      },
      {
        stepOrder: 3,
        approverRole: 'rektor',
        stepLabel: 'Pengesahan Final Rektor',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'sk-rektor-umum',
    name: 'SK Rektor — Kebijakan Strategis Umum',
    code: 'SK',
    domain: 'general',
    description: 'Surat Keputusan Rektor lintas bidang yang langsung disahkan tingkat universitas.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: true,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'rektor',
        stepLabel: 'Pengesahan Final Rektor',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'peraturan-pertimbangan-senat',
    name: 'Peraturan Akademik / Pertimbangan & Keputusan Senat',
    code: 'SNT',
    domain: 'senate_policy',
    description:
      'Statuta, peraturan akademik universitas, pertimbangan jabatan fungsional/guru besar, dan keputusan Senat Universitas.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: true,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'warek_1',
        stepLabel: 'Telaah Substansi Wakil Rektor I',
        isMandatory: false,
      },
      {
        stepOrder: 3,
        approverRole: 'ketua_senat',
        stepLabel: 'Pertimbangan & Persetujuan Ketua Senat',
        isMandatory: true,
      },
      {
        stepOrder: 4,
        approverRole: 'rektor',
        stepLabel: 'Penetapan Final Rektor',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'sk-dekan',
    name: 'Surat Keputusan (SK) Dekan Fakultas',
    code: 'SK-F',
    domain: 'academic',
    description: 'Surat Keputusan tingkat fakultas dan program studi yang disahkan oleh Dekan.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: true,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: ACADEMIC_FACULTY_PRODI_CODES,
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'kaprodi',
        stepLabel: 'Verifikasi Ketua Program Studi',
        isMandatory: false,
      },
      {
        stepOrder: 3,
        approverRole: 'dekan',
        stepLabel: 'Pengesahan Final Dekan Fakultas',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'se-rektorat',
    name: 'Surat Edaran (SE) Resmi Universitas',
    code: 'SE',
    domain: 'general',
    description:
      'Surat Edaran resmi universitas yang dipublikasikan untuk sivitas akademika dan publik.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: true,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'public',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'rektor',
        stepLabel: 'Pengesahan Final Rektor',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'st-fakultas',
    name: 'Surat Tugas (ST) Fakultas & Program Studi',
    code: 'ST',
    domain: 'academic',
    description:
      'Surat Tugas penugasan dosen, peneliti, atau tenaga kependidikan di lingkungan fakultas dan prodi.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: ACADEMIC_FACULTY_PRODI_CODES,
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'kaprodi',
        stepLabel: 'Persetujuan Awal Kaprodi',
        isMandatory: false,
      },
      {
        stepOrder: 3,
        approverRole: 'dekan',
        stepLabel: 'Pengesahan Dekan Fakultas',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'st-unit-bidang-1',
    name: 'Surat Tugas (ST) Biro & UPT Bidang I (Akademik/Kemahasiswaan)',
    code: 'ST-B1',
    domain: 'academic',
    description:
      'Surat Tugas untuk unit BAAK, Kemahasiswaan, LPPM, MBKM, Lab/Puskom, Perpustakaan, dan LSP.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: BIDANG_1_UNIT_CODES,
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'kepala_unit',
        stepLabel: 'Persetujuan Kepala Biro / UPT',
        isMandatory: false,
      },
      {
        stepOrder: 3,
        approverRole: 'warek_1',
        stepLabel: 'Pengesahan Wakil Rektor I',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'st-unit-bidang-2',
    name: 'Surat Tugas (ST) Biro & UPT Bidang II (SDM/Tata Laksana/Bisnis)',
    code: 'ST-B2',
    domain: 'hr_finance',
    description:
      'Surat Tugas untuk unit SDM, Tata Laksana & Kerjasama, Marketing & Bisnis, LKBH, YPDTP, dan PELET.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: BIDANG_2_UNIT_CODES,
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'kepala_unit',
        stepLabel: 'Persetujuan Kepala Biro / UPT',
        isMandatory: false,
      },
      {
        stepOrder: 3,
        approverRole: 'warek_2',
        stepLabel: 'Pengesahan Wakil Rektor II',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'mou',
    name: 'Nota Kesepahaman (MoU) / Perjanjian Kerja Sama (PKS)',
    code: 'MOU',
    domain: 'governance_cooperation',
    description:
      'Naskah kerja sama kelembagaan dengan mitra eksternal beserta pengingat masa berlaku.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: true,
    allowManualNumber: true,
    hasExpiry: true,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Telaah Redaksi & Kemitraan Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'warek_2',
        stepLabel: 'Verifikasi Wakil Rektor II (Bidang Kerjasama)',
        isMandatory: true,
      },
      {
        stepOrder: 3,
        approverRole: 'rektor',
        stepLabel: 'Pengesahan Final Rektor',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'nota-dinas-bidang-1',
    name: 'Nota Dinas / Usulan Bidang Akademik & Kemahasiswaan',
    code: 'ND-1',
    domain: 'academic',
    description: 'Nota dinas dan usulan kedinasan internal yang ditujukan ke Wakil Rektor I.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'warek_1',
        stepLabel: 'Disposisi / Persetujuan Wakil Rektor I',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'nota-dinas-bidang-2',
    name: 'Nota Dinas / Usulan Bidang SDM, Keuangan & Tata Laksana',
    code: 'ND-2',
    domain: 'governance_cooperation',
    description: 'Nota dinas dan usulan kedinasan internal yang ditujukan ke Wakil Rektor II.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'humas',
        stepLabel: 'Verifikasi Redaksi & Tata Naskah Humas',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'warek_2',
        stepLabel: 'Disposisi / Persetujuan Wakil Rektor II',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'dokumen-spmi',
    name: 'Dokumen Mutu, Kebijakan, Standar & SOP (SPMI)',
    code: 'SPMI',
    domain: 'quality_assurance',
    description:
      'Dokumen sistem penjaminan mutu internal (kebijakan, manual, standar, SOP, formulir mutu).',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: true,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [
      {
        stepOrder: 1,
        approverRole: 'ketua_spmi',
        stepLabel: 'Verifikasi & Validasi Ketua SPMI',
        isMandatory: true,
      },
      {
        stepOrder: 2,
        approverRole: 'rektor',
        stepLabel: 'Penetapan Rektor',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'rps',
    name: 'Rencana Pembelajaran Semester (RPS) & Perangkat Ajar',
    code: 'RPS',
    domain: 'academic',
    description: 'Perangkat perkuliahan program studi yang divalidasi oleh Ketua Program Studi.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: true,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: PRODI_CODES,
    flows: [
      {
        stepOrder: 1,
        approverRole: 'kaprodi',
        stepLabel: 'Verifikasi & Pengesahan Kaprodi',
        isMandatory: true,
      },
    ],
  },
  {
    slug: 'berita-acara',
    name: 'Berita Acara (Kegiatan, Rapat, Yudisium & Asesmen)',
    code: 'BA',
    domain: 'general',
    description:
      'Berita acara rapat, yudisium, asesmen, atau kegiatan unit kerja tanpa alur pengesahan berjenjang.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: false,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: false,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [],
  },
  {
    slug: 'arsip-umum',
    name: 'Arsip Digital / Sertifikat / Laporan Periodik & Referensi',
    code: 'ARSIP',
    domain: 'general',
    description:
      'Digitalisasi arsip fisik terdahulu, sertifikat akreditasi, laporan unit, dan dokumen referensi langsung.',
    numberFormat: DEFAULT_NUMBER_FORMAT,
    requiresApproval: false,
    requiresWetSignature: false,
    allowManualNumber: true,
    hasExpiry: true,
    defaultVisibility: 'internal',
    stampPosition: 'footer',
    unitCodes: [],
    flows: [],
  },
] as const;
