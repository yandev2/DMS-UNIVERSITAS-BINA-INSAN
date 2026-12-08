import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { loginSchema } from '@dms/shared';
import { Eye, EyeOff, Lock, LogIn, ShieldAlert } from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { resolveApiMediaUrl, usePublicLandingQuery } from '@/features/posts/api';
import { AuthApiError, useCurrentUserQuery, useLoginMutation } from '../api';

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins <= 0) return `${secs} detik`;
  return `${mins} menit ${String(secs).padStart(2, '0')} detik`;
}

export function LoginForm() {
  const navigate = useNavigate();
  const meQuery = useCurrentUserQuery();
  const landingQuery = usePublicLandingQuery();
  const loginMutation = useLoginMutation();
  const universityLogoUrl = resolveApiMediaUrl(landingQuery.data?.settings?.universityLogoUrl);
  const universityAcronym = landingQuery.data?.settings?.universityAcronym ?? 'UNIVBI';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  // Jika pengguna sudah memiliki sesi aktif, langsung arahkan ke panel admin
  useEffect(() => {
    if (!meQuery.isPending && meQuery.data) {
      void navigate({ to: '/admin' });
    }
  }, [meQuery.isPending, meQuery.data, navigate]);

  // Countdown real-time ketika rate limit / lockout (HTTP 429) aktif
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          setFieldError(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  const handlePasswordKeyEvent = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(event.getModifierState('CapsLock'));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (lockoutSeconds > 0) return;

    setFieldError(null);

    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Input login tidak valid');
      return;
    }

    try {
      await loginMutation.mutateAsync(parsed.data);
      await navigate({ to: '/admin' });
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 429) {
        const wait = err.retryAfterSeconds ?? 60;
        setLockoutSeconds(wait);
        setFieldError(err.message);
        return;
      }
      setFieldError(err instanceof Error ? err.message : 'Gagal masuk ke sistem');
    }
  };

  const isLocked = lockoutSeconds > 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2 text-center">
          {universityLogoUrl ? (
            <img
              src={universityLogoUrl}
              alt={`Logo ${universityAcronym}`}
              className="mx-auto h-12 w-12 rounded-lg object-contain"
            />
          ) : (
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
              BI
            </div>
          )}
          <CardTitle className="text-xl">Masuk DMS UNIVBI</CardTitle>
          <CardDescription>
            Gunakan alamat <strong>Email</strong> atau <strong>NIDN / NIP</strong> pegawai Anda.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {isLocked ? (
              <AutoAlert
                type="warning"
                title="Akses Masuk Dibatasi Sementara"
                message={`Demi keamanan akun dari percobaan masuk berulang, silakan tunggu ${formatCountdown(lockoutSeconds)} sebelum mencoba lagi.`}
                durationMs={0}
              />
            ) : fieldError ? (
              <AutoAlert
                type="error"
                message={fieldError}
                durationMs={0}
                onClose={() => setFieldError(null)}
              />
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="login-identifier">Email atau NIDN / NIP</Label>
              <Input
                id="login-identifier"
                name="identifier"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                placeholder="nama@univbinainsan.ac.id atau NIP/NIDN"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                disabled={loginMutation.isPending || isLocked}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Kata Sandi</Label>
              <div className="relative">
                <Input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={handlePasswordKeyEvent}
                  onKeyDown={handlePasswordKeyEvent}
                  disabled={loginMutation.isPending || isLocked}
                  className="pr-9"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                  disabled={loginMutation.isPending || isLocked}
                  className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {capsLockOn ? (
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--warning-fg)]">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                  Tombol Caps Lock aktif — periksa huruf besar/kecil kata sandi Anda.
                </p>
              ) : null}
            </div>

            <Button type="submit" className="w-full" disabled={loginMutation.isPending || isLocked}>
              {isLocked ? (
                <Lock />
              ) : loginMutation.isPending ? (
                <Lock className="animate-pulse" />
              ) : (
                <LogIn />
              )}
              {isLocked
                ? `Tunggu ${formatCountdown(lockoutSeconds)}`
                : loginMutation.isPending
                  ? 'Memverifikasi...'
                  : 'Masuk ke Panel Admin'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
