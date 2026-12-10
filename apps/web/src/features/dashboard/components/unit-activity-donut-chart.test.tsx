// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildUnitDonutSlices,
  UnitActivityDonutChart,
  type UnitActivityChartPayload,
} from './unit-activity-donut-chart';

afterEach(() => {
  cleanup();
});

const SAMPLE_UNITS = Array.from({ length: 9 }, (_, i) => ({
  unitId: i + 1,
  unitCode: `U${i + 1}`,
  unitName: `Unit Kerja ${i + 1}`,
  documents: 10 - i,
  incomingLetters: i === 0 ? 2 : 1,
  outgoingLetters: i === 1 ? 5 : 1,
  total: 10 - i + (i === 0 ? 2 : 1) + (i === 1 ? 5 : 1),
}));

const SAMPLE_PAYLOAD: UnitActivityChartPayload = {
  scope: 'global',
  totals: {
    documents: SAMPLE_UNITS.reduce((acc, u) => acc + u.documents, 0),
    incomingLetters: SAMPLE_UNITS.reduce((acc, u) => acc + u.incomingLetters, 0),
    outgoingLetters: SAMPLE_UNITS.reduce((acc, u) => acc + u.outgoingLetters, 0),
    all: SAMPLE_UNITS.reduce((acc, u) => acc + u.total, 0),
  },
  units: SAMPLE_UNITS,
};

describe('UnitActivityDonutChart', () => {
  it('mengelompokkan Top 7 unit teraktif + 1 irisan Unit Lainnya dengan total persentase 100%', () => {
    const { total, slices } = buildUnitDonutSlices(SAMPLE_UNITS, 'all', 7);

    expect(total).toBe(SAMPLE_PAYLOAD.totals.all);
    expect(slices).toHaveLength(8);
    expect(slices[0]?.unitCode).toBe('U2'); // 9 + 1 + 5 = 15 > U1 (10 + 2 + 1 = 13)
    expect(slices[7]?.isOther).toBe(true);
    expect(slices[7]?.unitCount).toBe(2);

    const pctSum = slices.reduce((acc, s) => acc + s.percentage, 0);
    expect(pctSum).toBeCloseTo(100, 4);
  });

  it('merender diagram donut interaktif dan memperbarui tampilan saat switcher metrik diklik', () => {
    render(<UnitActivityDonutChart year={2026} month={null} data={SAMPLE_PAYLOAD} />);

    expect(screen.getByRole('img', { name: /Diagram donut Semua per unit/i })).toBeInTheDocument();
    expect(screen.getByText('Seluruh Universitas')).toBeInTheDocument();
    expect(screen.getByText('Unit Kerja 2')).toBeInTheDocument();

    const outgoingTab = screen.getByRole('tab', { name: 'Surat Keluar' });
    fireEvent.click(outgoingTab);

    expect(
      screen.getByRole('img', { name: /Diagram donut Surat Keluar per unit/i }),
    ).toBeInTheDocument();
  });

  it('menampilkan empty state yang rapi saat belum ada aktivitas', () => {
    render(
      <UnitActivityDonutChart
        year={2026}
        month={5}
        data={{
          scope: 'subtree',
          totals: { documents: 0, incomingLetters: 0, outgoingLetters: 0, all: 0 },
          units: [],
        }}
      />,
    );

    expect(screen.getByText(/Belum ada aktivitas pengajuan pada Mei 2026/i)).toBeInTheDocument();
    expect(screen.getByText('Subtree Komando')).toBeInTheDocument();
  });
});
