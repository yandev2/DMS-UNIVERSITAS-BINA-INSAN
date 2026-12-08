import { useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { submitPublicResearchPermitSchema } from '@dms/shared';
import { CheckCircle2, Copy, FileCheck2, Search } from 'lucide-react';
import { PublicShell } from '@/components/shared/public-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { usePublicProdisQuery, useSubmitPublicPermitMutation } from '../api';

export function PublicPermitFormPage() {
  const prodisQuery = usePublicProdisQuery();
  const submitMutation = useSubmitPublicPermitMutation();

  const [studentName, setStudentName] = useState('');
  const [nim, setNim] = useState('');
  const [phone, setPhone] = useState('');
  const [unitId, setUnitId] = useState('');
  const [destinationAttention, setDestinationAttention] = useState('');
  const [researchLocation, setResearchLocation] = useState('');
  const [researchTitle, setResearchTitle] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    requestCode: string;
    nim: string;
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const prodis = prodisQuery.data ?? [];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = submitPublicResearchPermitSchema.safeParse({
      studentName,
      nim,
      phone: phone.trim() || null,
      unitId: Number(unitId),
      destinationAttention: destinationAttention.trim() || null,
      researchLocation,
      researchTitle,
      website,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Mohon lengkapi seluruh kolom wajib.');
      return;
    }

    try {
      const res = await submitMutation.mutateAsync(parsed.data);
      setSubmitted({
        requestCode: res.requestCode,
        nim: parsed.data.nim.toUpperCase(),
        message: res.message,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim permohonan');
    }
  };

  const handleCopyCode = async () => {
    if (!submitted) return;
    await navigator.clipboard.writeText(submitted.requestCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <PublicShell>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Layanan Izin Penelitian Mahasiswa
            </h1>
            <p className="text-xs text-muted-foreground">
              Pengajuan surat izin penelitian resmi secara daring ke Program Studi &amp; Humas.
            </p>
          </div>
          <Link to="/izin-penelitian/status">
            <Button variant="outline" size="sm">
              <Search />
              Lacak Status Permohonan
            </Button>
          </Link>
        </div>
        {submitted ? (
          <Card className="border-success-border bg-success-bg/35">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg text-success-fg">
                <CheckCircle2 className="h-5 w-5" />
                <span>Permohonan Izin Penelitian Berhasil Dikirim</span>
              </CardTitle>
              <CardDescription>{submitted.message}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-border bg-card p-4 text-center">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Kode Permohonan Anda
                </div>
                <div className="mt-1 font-mono text-2xl font-bold tracking-wide text-primary">
                  {submitted.requestCode}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">NIM: {submitted.nim}</div>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleCopyCode()}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copied ? 'Tersalin!' : 'Salin Kode'}</span>
                  </Button>
                  <Link
                    to="/izin-penelitian/status"
                    search={{ code: submitted.requestCode, nim: submitted.nim }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Cek Status Permohonan</span>
                  </Link>
                </div>
              </div>

              <div className="text-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSubmitted(null);
                    setResearchTitle('');
                    setResearchLocation('');
                    setDestinationAttention('');
                  }}
                >
                  Ajukan Permohonan Lain
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileCheck2 className="h-5 w-5 text-primary" />
                <span>Formulir Pengajuan Surat Izin Penelitian</span>
              </CardTitle>
              <CardDescription>
                Isi data akademik dan lokasi penelitian dengan benar. Setelah diverifikasi oleh
                Humas & Tata Persuratan, nomor surat resmi akan diterbitkan otomatis sesuai format
                Program Studi Anda.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {errorMsg ? (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  >
                    {errorMsg}
                  </div>
                ) : null}

                {/* Honeypot anti-bot tersembunyi */}
                <div aria-hidden="true" className="hidden">
                  <label htmlFor="hp-website">Website</label>
                  <input
                    id="hp-website"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="rp-name">Nama Lengkap Mahasiswa *</Label>
                    <Input
                      id="rp-name"
                      placeholder="Sesuai KTM / KTP"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rp-nim">NIM *</Label>
                    <Input
                      id="rp-nim"
                      placeholder="Contoh: 230101001"
                      value={nim}
                      onChange={(e) => setNim(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="rp-prodi">Program Studi *</Label>
                    <Select
                      id="rp-prodi"
                      value={unitId}
                      onChange={(e) => setUnitId(e.target.value)}
                      required
                    >
                      <option value="">-- Pilih Program Studi --</option>
                      {prodis.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.degreeLevel ?? 'S1'} — {p.facultyCode ?? p.code})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rp-phone">Nomor WhatsApp / HP</Label>
                    <Input
                      id="rp-phone"
                      placeholder="08xxxxxxxxxx"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="rp-att">Ditujukan Kepada (Yth.)</Label>
                    <Input
                      id="rp-att"
                      placeholder="Contoh: Kepala Dinas Kesehatan"
                      value={destinationAttention}
                      onChange={(e) => setDestinationAttention(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rp-loc">Instansi / Lokasi Penelitian *</Label>
                    <Input
                      id="rp-loc"
                      placeholder="Contoh: Pemerintah Kota Lubuklinggau"
                      value={researchLocation}
                      onChange={(e) => setResearchLocation(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="rp-title">Judul Penelitian / Skripsi *</Label>
                  <textarea
                    id="rp-title"
                    rows={3}
                    placeholder="Tuliskan judul lengkap penelitian Anda (minimal 10 karakter)"
                    value={researchTitle}
                    onChange={(e) => setResearchTitle(e.target.value)}
                    required
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <span className="text-[11px] text-muted-foreground">
                    Proteksi anti-spam aktif (jeda 5 menit per NIM/Prodi).
                  </span>
                  <Button type="submit" disabled={submitMutation.isPending}>
                    {submitMutation.isPending ? 'Mengirim...' : 'Kirim Permohonan Izin Penelitian'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </main>
    </PublicShell>
  );
}
