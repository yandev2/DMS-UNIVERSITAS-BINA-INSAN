import { useState, type FormEvent } from 'react';
import type { UpdateLandingPageSettingsInput } from '@dms/shared';
import { CheckCircle2, FileText, Globe, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  resolveApiMediaUrl,
  useLandingSettingsQuery,
  useUpdateLandingSettingsMutation,
  useUploadLandingAssetMutation,
} from '../api';

type CmsEditorTab = 'identity' | 'hero' | 'sections' | 'contact';

export function CmsLandingSettingsEditor({
  onFeedback,
}: {
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const settingsQuery = useLandingSettingsQuery();
  const updateSettings = useUpdateLandingSettingsMutation();
  const uploadAsset = useUploadLandingAssetMutation();
  const s = settingsQuery.data;

  const [cmsTab, setCmsTab] = useState<CmsEditorTab>('identity');
  const [draft, setDraft] = useState<UpdateLandingPageSettingsInput>({});

  if (settingsQuery.isPending || !s) {
    return <p className="text-xs text-muted-foreground">Memuat konfigurasi CMS beranda...</p>;
  }

  const val = <K extends keyof UpdateLandingPageSettingsInput>(
    key: K,
    fallback: string | number | null,
  ): string => {
    const v = draft[key];
    if (v !== undefined && v !== null) return String(v);
    return fallback !== null ? String(fallback) : '';
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await updateSettings.mutateAsync(draft);
      setDraft({});
      onFeedback({ type: 'ok', text: 'Pengaturan Beranda & Konten CMS berhasil disimpan.' });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan CMS',
      });
    }
  };

  const logoPreviewUrl = resolveApiMediaUrl(s.universityLogoUrl ?? s.universityLogoPath);
  const faviconPreviewUrl = resolveApiMediaUrl(s.faviconUrl ?? s.faviconPath);
  const bannerPreviewUrl = resolveApiMediaUrl(s.heroBannerUrl ?? s.heroBannerPath);

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Pengaturan Beranda &amp; Konten CMS
          </h2>
          <p className="text-xs text-muted-foreground">
            Seluruh perubahan konten dan aset langsung tampil dinamis pada portal publik.
          </p>
        </div>
        <Button type="submit" size="sm" disabled={updateSettings.isPending}>
          <CheckCircle2 className="h-4 w-4" />
          <span>{updateSettings.isPending ? 'Menyimpan...' : 'Simpan Perubahan Pengaturan'}</span>
        </Button>
      </div>

      <SegmentedTabs<CmsEditorTab>
        value={cmsTab}
        onChange={setCmsTab}
        items={[
          { id: 'identity', label: 'Identitas Kampus & Header', icon: ShieldCheck },
          { id: 'hero', label: 'Hero Banner & CTA', icon: ImageIcon },
          { id: 'sections', label: 'Seksi Dokumen & Berita', icon: FileText },
          { id: 'contact', label: 'Kontak & Media Sosial', icon: Globe },
        ]}
      />

      {cmsTab === 'identity' ? (
        <Card>
          <CardHeader>
            <CardTitle>Identitas Resmi Universitas &amp; Sistem</CardTitle>
            <CardDescription className="text-xs">
              Konfigurasi nama resmi institusi, akronim monogram, nama sistem e-Arsip, dan logo
              resmi.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Nama Universitas *</Label>
                <Input
                  value={val('universityName', s.universityName)}
                  onChange={(e) => setDraft((d) => ({ ...d, universityName: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Akronim Monogram *</Label>
                <Input
                  value={val('universityAcronym', s.universityAcronym)}
                  onChange={(e) => setDraft((d) => ({ ...d, universityAcronym: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Nama Sistem e-Arsip *</Label>
                <Input
                  value={val('systemName', s.systemName)}
                  onChange={(e) => setDraft((d) => ({ ...d, systemName: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Slogan / Tagline Institusi</Label>
                <Input
                  value={val('systemTagline', s.systemTagline)}
                  onChange={(e) => setDraft((d) => ({ ...d, systemTagline: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-4 pt-1 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-xs">Logo Resmi Universitas</Label>
                {logoPreviewUrl ? (
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-2.5">
                    <img
                      src={logoPreviewUrl}
                      alt="Logo Resmi Universitas"
                      className="h-14 w-14 shrink-0 rounded border border-border bg-card object-contain p-1"
                    />
                    <div className="min-w-0 text-xs">
                      <div className="font-medium text-foreground">Logo aktif terpasang</div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">
                        {s.universityLogoPath}
                      </div>
                    </div>
                  </div>
                ) : null}
                <FileUpload
                  accept="image/*"
                  maxSizeMB={5}
                  compact
                  disabled={uploadAsset.isPending}
                  value={null}
                  onChange={(f) => {
                    if (f) {
                      void uploadAsset
                        .mutateAsync({ field: 'logo', file: f })
                        .then(() =>
                          onFeedback({ type: 'ok', text: 'Logo resmi universitas diperbarui.' }),
                        )
                        .catch((err) =>
                          onFeedback({
                            type: 'err',
                            text: err instanceof Error ? err.message : 'Gagal unggah logo',
                          }),
                        );
                    }
                  }}
                  label="Tarik logo universitas atau klik untuk mengganti"
                  hint="PNG, JPG, WEBP, atau SVG • Maksimal 5MB"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Favicon Tab Browser</Label>
                {faviconPreviewUrl ? (
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-2.5">
                    <img
                      src={faviconPreviewUrl}
                      alt="Favicon Tab Browser"
                      className="h-14 w-14 shrink-0 rounded border border-border bg-card object-contain p-1"
                    />
                    <div className="min-w-0 text-xs">
                      <div className="font-medium text-foreground">Favicon aktif terpasang</div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">
                        {s.faviconPath}
                      </div>
                    </div>
                  </div>
                ) : null}
                <FileUpload
                  accept="image/*"
                  maxSizeMB={2}
                  compact
                  disabled={uploadAsset.isPending}
                  value={null}
                  onChange={(f) => {
                    if (f) {
                      void uploadAsset
                        .mutateAsync({ field: 'favicon', file: f })
                        .then(() =>
                          onFeedback({ type: 'ok', text: 'Favicon tab browser diperbarui.' }),
                        )
                        .catch((err) =>
                          onFeedback({
                            type: 'err',
                            text: err instanceof Error ? err.message : 'Gagal unggah favicon',
                          }),
                        );
                    }
                  }}
                  label="Tarik ikon favicon atau klik untuk mengganti"
                  hint="PNG, ICO, atau WebP • Maksimal 2MB"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {cmsTab === 'hero' ? (
        <Card>
          <CardHeader>
            <CardTitle>Banner Utama &amp; Sambutan Beranda</CardTitle>
            <CardDescription className="text-xs">
              Kelola teks sambutan hero, lencana institusi, tombol aksi (CTA), dan foto banner utama
              beranda.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Teks Lencana (Badge) Hero *</Label>
                <Input
                  value={val('heroBadge', s.heroBadge)}
                  onChange={(e) => setDraft((d) => ({ ...d, heroBadge: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Judul Utama (Headline) *</Label>
                <Input
                  value={val('heroTitle', s.heroTitle)}
                  onChange={(e) => setDraft((d) => ({ ...d, heroTitle: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Sub-judul Sambutan (Tagline Deskripsi)</Label>
                <textarea
                  rows={2}
                  value={val('heroSubtitle', s.heroSubtitle)}
                  onChange={(e) => setDraft((d) => ({ ...d, heroSubtitle: e.target.value }))}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Foto Banner Latar Hero</Label>
              {bannerPreviewUrl ? (
                <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-2.5">
                  <img
                    src={bannerPreviewUrl}
                    alt="Foto Banner Latar Hero"
                    className="h-16 w-28 shrink-0 rounded border border-border object-cover"
                  />
                  <div className="min-w-0 text-xs">
                    <div className="font-medium text-foreground">Banner aktif terpasang</div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">
                      {s.heroBannerPath}
                    </div>
                  </div>
                </div>
              ) : null}
              <FileUpload
                accept="image/*"
                maxSizeMB={10}
                compact
                disabled={uploadAsset.isPending}
                value={null}
                onChange={(f) => {
                  if (f) {
                    void uploadAsset
                      .mutateAsync({ field: 'banner', file: f })
                      .then(() => onFeedback({ type: 'ok', text: 'Foto banner hero diperbarui.' }))
                      .catch((err) =>
                        onFeedback({
                          type: 'err',
                          text: err instanceof Error ? err.message : 'Gagal unggah banner',
                        }),
                      );
                  }
                }}
                label="Tarik foto banner latar hero atau klik untuk mengganti"
                hint="JPG, PNG, WEBP • Maksimal 10MB"
              />
            </div>

            <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Label Tombol Utama (CTA 1) *</Label>
                <Input
                  value={val('heroCtaPrimaryLabel', s.heroCtaPrimaryLabel)}
                  onChange={(e) => setDraft((d) => ({ ...d, heroCtaPrimaryLabel: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Tautan Target Tombol Utama (CTA 1) *</Label>
                <Input
                  value={val('heroCtaPrimaryUrl', s.heroCtaPrimaryUrl)}
                  onChange={(e) => setDraft((d) => ({ ...d, heroCtaPrimaryUrl: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Label Tombol Sekunder (CTA 2) *</Label>
                <Input
                  value={val('heroCtaSecondaryLabel', s.heroCtaSecondaryLabel)}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, heroCtaSecondaryLabel: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Tautan Target Tombol Sekunder (CTA 2) *</Label>
                <Input
                  value={val('heroCtaSecondaryUrl', s.heroCtaSecondaryUrl)}
                  onChange={(e) => setDraft((d) => ({ ...d, heroCtaSecondaryUrl: e.target.value }))}
                  required
                />
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {cmsTab === 'sections' ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Seksi Tabel Dokumen Publik</CardTitle>
              <CardDescription className="text-xs">
                Atur judul, keterangan, dan jumlah naskah dinas bertaraf akses publik per halaman.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Badge Seksi Dokumen *</Label>
                <Input
                  value={val('docsSectionBadge', s.docsSectionBadge)}
                  onChange={(e) => setDraft((d) => ({ ...d, docsSectionBadge: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Judul Seksi Dokumen *</Label>
                <Input
                  value={val('docsSectionTitle', s.docsSectionTitle)}
                  onChange={(e) => setDraft((d) => ({ ...d, docsSectionTitle: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Deskripsi Seksi Dokumen</Label>
                <textarea
                  rows={2}
                  value={val('docsSectionDescription', s.docsSectionDescription)}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, docsSectionDescription: e.target.value }))
                  }
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label>Jumlah Dokumen Per Halaman (Paginasi) *</Label>
                <Input
                  type="number"
                  min={5}
                  max={50}
                  value={val('docsPerPage', s.docsPerPage)}
                  onChange={(e) => setDraft((d) => ({ ...d, docsPerPage: Number(e.target.value) }))}
                  required
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Seksi Warta &amp; Dokumentasi Kegiatan Kampus</CardTitle>
              <CardDescription className="text-xs">
                Konfigurasi tampilan berita kampus di halaman utama (maksimal 5–20 item).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Badge Seksi Berita *</Label>
                <Input
                  value={val('newsSectionBadge', s.newsSectionBadge)}
                  onChange={(e) => setDraft((d) => ({ ...d, newsSectionBadge: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Judul Seksi Berita *</Label>
                <Input
                  value={val('newsSectionTitle', s.newsSectionTitle)}
                  onChange={(e) => setDraft((d) => ({ ...d, newsSectionTitle: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Deskripsi Seksi Berita</Label>
                <textarea
                  rows={2}
                  value={val('newsSectionDescription', s.newsSectionDescription)}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, newsSectionDescription: e.target.value }))
                  }
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label>Maksimal Berita di Beranda (1 - 20 Item) *</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={val('newsMaxItems', s.newsMaxItems)}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, newsMaxItems: Number(e.target.value) }))
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Label Tombol Lihat Semua *</Label>
                <Input
                  value={val('newsViewAllLabel', s.newsViewAllLabel)}
                  onChange={(e) => setDraft((d) => ({ ...d, newsViewAllLabel: e.target.value }))}
                  required
                />
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {cmsTab === 'contact' ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Kontak Resmi Institusi</CardTitle>
              <CardDescription className="text-xs">
                Informasi narahubung yang ditampilkan pada footer halaman beranda.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>Alamat Lengkap Kampus</Label>
                <textarea
                  rows={2}
                  value={val('campusAddress', s.campusAddress)}
                  onChange={(e) => setDraft((d) => ({ ...d, campusAddress: e.target.value }))}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label>Nomor Telepon Resmi</Label>
                <Input
                  value={val('campusPhone', s.campusPhone)}
                  onChange={(e) => setDraft((d) => ({ ...d, campusPhone: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Alamat Email Resmi Kampus</Label>
                <Input
                  value={val('campusEmail', s.campusEmail)}
                  onChange={(e) => setDraft((d) => ({ ...d, campusEmail: e.target.value }))}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Tautan Google Maps Kampus</Label>
                <Input
                  value={val('campusMapsUrl', s.campusMapsUrl)}
                  onChange={(e) => setDraft((d) => ({ ...d, campusMapsUrl: e.target.value }))}
                  placeholder="https://maps.google.com/..."
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Teks Hak Cipta (Footer)</Label>
                <Input
                  value={val('copyrightText', s.copyrightText)}
                  onChange={(e) => setDraft((d) => ({ ...d, copyrightText: e.target.value }))}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Akun Media Sosial Resmi Universitas</CardTitle>
              <CardDescription className="text-xs">
                Tautan ke kanal media sosial resmi untuk memudahkan sivitas akademika dan publik.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Akun Instagram Resmi</Label>
                <Input
                  value={val('socialInstagram', s.socialInstagram)}
                  onChange={(e) => setDraft((d) => ({ ...d, socialInstagram: e.target.value }))}
                  placeholder="https://instagram.com/..."
                />
              </div>
              <div className="space-y-1">
                <Label>Kanal YouTube Resmi</Label>
                <Input
                  value={val('socialYoutube', s.socialYoutube)}
                  onChange={(e) => setDraft((d) => ({ ...d, socialYoutube: e.target.value }))}
                  placeholder="https://youtube.com/@..."
                />
              </div>
              <div className="space-y-1">
                <Label>Halaman Facebook Resmi</Label>
                <Input
                  value={val('socialFacebook', s.socialFacebook)}
                  onChange={(e) => setDraft((d) => ({ ...d, socialFacebook: e.target.value }))}
                  placeholder="https://facebook.com/..."
                />
              </div>
              <div className="space-y-1">
                <Label>Profil LinkedIn Resmi</Label>
                <Input
                  value={val('socialLinkedin', s.socialLinkedin)}
                  onChange={(e) => setDraft((d) => ({ ...d, socialLinkedin: e.target.value }))}
                  placeholder="https://linkedin.com/school/..."
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Akun Twitter / X Resmi</Label>
                <Input
                  value={val('socialTwitter', s.socialTwitter)}
                  onChange={(e) => setDraft((d) => ({ ...d, socialTwitter: e.target.value }))}
                  placeholder="https://x.com/..."
                />
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </form>
  );
}
