import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { AlertTriangle, ArrowLeft, Home, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function RouteErrorFallback({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const message =
    error instanceof Error && error.message
      ? error.message
      : 'Terjadi kesalahan tak terduga saat memuat halaman ini.';

  const handleRetry = () => {
    reset();
    void router.invalidate();
  };

  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-destructive-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive-bg text-destructive-fg">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-base font-bold text-foreground">Gagal Memuat Halaman</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{message}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Button size="sm" onClick={handleRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Coba Lagi</span>
          </Button>
          <Link to="/">
            <Button size="sm" variant="outline">
              <Home className="h-3.5 w-3.5" />
              <span>Kembali ke Beranda</span>
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function RoutePendingFallback() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-8">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

export function RouteNotFoundFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-sm font-bold text-muted-foreground">
          404
        </div>
        <h1 className="mt-4 text-base font-bold text-foreground">Halaman Tidak Ditemukan</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          Tautan yang Anda buka tidak tersedia atau telah dipindahkan.
        </p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <Link to="/">
            <Button size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Beranda</span>
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
