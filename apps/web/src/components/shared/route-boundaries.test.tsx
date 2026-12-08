// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const invalidateMock = vi.fn(() => Promise.resolve());

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
  useRouter: () => ({ invalidate: invalidateMock }),
}));

import {
  RouteErrorFallback,
  RouteNotFoundFallback,
  RoutePendingFallback,
} from './route-boundaries';

afterEach(() => {
  cleanup();
  invalidateMock.mockClear();
});

describe('Route Boundaries UI Components', () => {
  it('merender RoutePendingFallback sebagai skeleton transisi rute', () => {
    const { container } = render(<RoutePendingFallback />);
    expect(container.firstElementChild).not.toBeNull();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });

  it('merender RouteNotFoundFallback dengan status 404 dan tautan kembali ke beranda', () => {
    render(<RouteNotFoundFallback />);
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText('Halaman Tidak Ditemukan')).toBeInTheDocument();
    const homeLink = screen.getByRole('link', { name: /Kembali ke Beranda/i });
    expect(homeLink).toHaveAttribute('href', '/');
  });

  it('merender RouteErrorFallback dan menjalankan reset + router.invalidate saat tombol Coba Lagi diklik', () => {
    const resetMock = vi.fn();
    render(
      <RouteErrorFallback
        error={new Error('Koneksi API terputus')}
        info={{ componentStack: '' }}
        reset={resetMock}
      />,
    );

    expect(screen.getByText('Gagal Memuat Halaman')).toBeInTheDocument();
    expect(screen.getByText('Koneksi API terputus')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));
    expect(resetMock).toHaveBeenCalledTimes(1);
    expect(invalidateMock).toHaveBeenCalledTimes(1);
  });
});
