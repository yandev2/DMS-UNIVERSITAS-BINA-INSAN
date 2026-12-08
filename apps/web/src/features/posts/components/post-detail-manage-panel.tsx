import { useState } from 'react';
import type { PostStatus } from '@dms/shared';
import { CheckCircle2, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { resolveApiMediaUrl, useDeletePostPhotoMutation, useUploadPostPhotoMutation } from '../api';

export interface PostDetailManagePanelProps {
  post: {
    id: number;
    title: string;
    slug: string;
    status: PostStatus;
    moderationNote: string | null;
    photos: Array<{
      id: number;
      originalFileName: string;
      thumbnailUrl: string;
      fileSize: number;
      width: number | null;
      height: number | null;
      isCover: boolean;
      isCompressed: boolean;
    }>;
    permissions: {
      canEdit: boolean;
    };
  };
  canModerate: boolean;
  modNote: string;
  onModNoteChange: (val: string) => void;
  onModerate: (action: 'publish' | 'revision' | 'archive') => void;
  isModerating: boolean;
  onSubmitForReview: () => Promise<void>;
  onClose: () => void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}

export function PostDetailManagePanel(props: PostDetailManagePanelProps) {
  const uploadPhoto = useUploadPostPhotoMutation(props.post.id);
  const deletePhoto = useDeletePostPhotoMutation(props.post.id);
  const [caption, setCaption] = useState('');

  const handlePhotoUpload = async (file: File) => {
    try {
      const res = (await uploadPhoto.mutateAsync({ file, caption })) as {
        data?: { compressionMode?: string };
      };
      setCaption('');
      props.onFeedback({
        type: 'ok',
        text:
          res.data?.compressionMode === 'async_worker'
            ? `Foto '${file.name}' (> 1 MB) diunggah dan sedang dikompresi ke WebP <= 980 KB di worker.`
            : `Foto '${file.name}' berhasil dikompresi langsung menjadi WebP + thumbnail 480px.`,
      });
    } catch (err) {
      props.onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah foto',
      });
    }
  };

  return (
    <Card className="border-primary/40">
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
        <div>
          <CardTitle>Kelola Galeri &amp; Moderasi: {props.post.title}</CardTitle>
          <CardDescription className="text-xs">
            Slug: `/berita/{props.post.slug}` • Status: {props.post.status}
          </CardDescription>
        </div>
        <Button variant="ghost" size="icon" onClick={props.onClose}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {props.post.moderationNote ? (
          <div className="rounded-md border border-warning-border bg-warning-bg/50 px-3 py-2 text-xs">
            <strong>Catatan Moderasi:</strong> {props.post.moderationNote}
          </div>
        ) : null}

        {/* Smart Hybrid Photo Uploader */}
        <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-xs font-semibold">
                Galeri Foto Dokumentasi (Smart Hybrid `sharp` WebP &lt;= 980 KB + Thumb 480px)
              </div>
              <div className="text-[11px] text-muted-foreground">
                JPG/PNG/WebP hingga 50 MB (HEIC/RAW &amp; &gt;80 MP ditolak otomatis).
              </div>
            </div>
            {props.post.permissions.canEdit ? (
              <div className="w-full space-y-2">
                <Input
                  className="h-8 max-w-xs text-xs"
                  placeholder="Caption foto (opsional)"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                />
                <FileUpload
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  maxSizeMB={10}
                  compact
                  disabled={uploadPhoto.isPending}
                  value={null}
                  onChange={(f) => {
                    if (f) void handlePhotoUpload(f);
                  }}
                  label={
                    uploadPhoto.isPending
                      ? 'Mengunggah & memproses foto...'
                      : 'Tarik foto kegiatan ke sini atau klik untuk mengunggah'
                  }
                  hint="Format: JPG, PNG, WebP, GIF • Maksimal 10MB"
                />
              </div>
            ) : null}
          </div>

          {props.post.photos.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {props.post.photos.map((p) => (
                <div key={p.id} className="overflow-hidden rounded-md border border-border bg-card">
                  <img
                    src={resolveApiMediaUrl(p.thumbnailUrl) ?? ''}
                    alt={p.originalFileName}
                    className="h-28 w-full object-cover"
                    loading="lazy"
                  />
                  <div className="flex items-center justify-between gap-1 p-1.5 text-[11px]">
                    <span className="truncate text-muted-foreground">
                      {Math.round(p.fileSize / 1024)} KB {p.isCover ? '• Cover' : ''}
                    </span>
                    {props.post.permissions.canEdit ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        onClick={() => void deletePhoto.mutateAsync(p.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Belum ada foto dokumentasi.</p>
          )}
        </div>

        {/* Moderation Controls */}
        {props.canModerate ? (
          <div className="space-y-2 rounded-md border border-info-border bg-info-bg/35 p-3">
            <div className="text-xs font-semibold">Panel Moderasi Berita (Humas / Super Admin)</div>
            <Input
              className="h-8 text-xs"
              placeholder="Catatan moderasi (wajib diisi jika meminta revisi)..."
              value={props.modNote}
              onChange={(e) => props.onModNoteChange(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={props.isModerating}
                onClick={() => props.onModerate('publish')}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Terbitkan ke Portal Publik</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={props.isModerating}
                onClick={() => props.onModerate('revision')}
              >
                Minta Revisi
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={props.isModerating}
                onClick={() => props.onModerate('archive')}
              >
                Arsipkan
              </Button>
            </div>
          </div>
        ) : props.post.status === 'draft' || props.post.status === 'revision' ? (
          <Button size="sm" onClick={() => void props.onSubmitForReview()}>
            Ajukan ke Moderasi Humas
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
