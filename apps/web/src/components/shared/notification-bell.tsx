import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Archive, Bell, Clock, Database, ExternalLink, FileWarning, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  useDeleteNotificationMutation,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotificationsQuery,
  type UserNotificationItem,
} from '@/features/operations/api';

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Baru saja';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}j lalu`;
  return `${Math.floor(diffSec / 86400)}h lalu`;
}

function getNotificationMeta(item: UserNotificationItem): {
  title: string;
  description: string;
  href: string;
  kind: 'backup' | 'export' | 'doc';
} {
  const d = item.data ?? {};
  switch (item.type) {
    case 'system_backup_completed':
      return {
        title: 'Backup Sistem Selesai',
        description: `Arsip ${String(d['fileName'] ?? '')} siap diunduh.`,
        href: '/admin/system',
        kind: 'backup',
      };
    case 'system_backup_failed':
      return {
        title: 'Backup Sistem Gagal',
        description: String(d['error'] ?? 'Terjadi kesalahan saat memproses backup.'),
        href: '/admin/system',
        kind: 'backup',
      };
    case 'system_restore_completed':
      return {
        title: 'Restore Database Selesai',
        description: `Database dipulihkan dari ${String(d['fileName'] ?? '')}.`,
        href: '/admin/system',
        kind: 'backup',
      };
    case 'system_restore_failed':
      return {
        title: 'Restore Database Gagal',
        description: String(d['error'] ?? 'Terjadi kesalahan saat memulihkan database.'),
        href: '/admin/system',
        kind: 'backup',
      };
    case 'bulk_export_completed':
      return {
        title: 'Paket Ekspor Selesai',
        description: `Ekspor ${String(d['moduleType'] ?? '')} (${String(d['totalFiles'] ?? 0)} entri) siap diunduh.`,
        href: '/admin/exports',
        kind: 'export',
      };
    case 'bulk_export_failed':
      return {
        title: 'Paket Ekspor Gagal',
        description: String(d['error'] ?? 'Gagal memproses paket ekspor.'),
        href: '/admin/exports',
        kind: 'export',
      };
    case 'document_expiry_reminder':
      return {
        title: 'Pengingat Masa Berlaku Dokumen',
        description: String(d['title'] ?? 'Dokumen mendekati masa berlaku.'),
        href: d['documentId'] ? `/admin/documents/${String(d['documentId'])}` : '/admin/documents',
        kind: 'doc',
      };
    default:
      return {
        title: 'Notifikasi Sistem',
        description: String(d['message'] ?? item.type),
        href: '/admin',
        kind: 'doc',
      };
  }
}

export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const notifQuery = useNotificationsQuery();
  const markReadMutation = useMarkNotificationReadMutation();
  const markAllMutation = useMarkAllNotificationsReadMutation();
  const deleteMutation = useDeleteNotificationMutation();

  const items = notifQuery.data?.items ?? [];
  const unreadCount = notifQuery.data?.unreadCount ?? 0;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleOpenItem = async (item: UserNotificationItem, href: string) => {
    if (!item.readAt) {
      void markReadMutation.mutateAsync(item.id).catch(() => {});
    }
    setOpen(false);
    await navigate({ to: href });
  };

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Notifikasi"
        className="relative h-10 w-10 rounded-lg border-border/80 bg-background/60 text-muted-foreground hover:text-foreground"
        onClick={() => setOpen((v) => !v)}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-card" />
        ) : null}
      </Button>

      {open ? (
        <div className="dms-animate-popover absolute right-0 z-50 mt-2 w-80 origin-top-right overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-lg sm:w-96">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Notifikasi</span>
              {unreadCount > 0 ? (
                <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                  {unreadCount} baru
                </span>
              ) : null}
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() => void markAllMutation.mutateAsync()}
              >
                Tandai semua dibaca
              </button>
            ) : null}
          </div>

          <div className="max-h-96 divide-y divide-border overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                Belum ada notifikasi.
              </div>
            ) : (
              items.map((item) => {
                const meta = getNotificationMeta(item);
                const isUnread = !item.readAt;
                const Icon =
                  meta.kind === 'backup'
                    ? Database
                    : meta.kind === 'export'
                      ? Archive
                      : FileWarning;

                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40 ${
                      isUnread ? 'bg-primary/5' : ''
                    }`}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted/40">
                      <Icon className="h-4 w-4 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleOpenItem(item, meta.href)}
                          className="text-left text-xs font-semibold text-foreground hover:underline"
                        >
                          {meta.title}
                        </button>
                        {isUnread ? (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-destructive" />
                        ) : null}
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {meta.description}
                      </p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {formatRelativeTime(item.createdAt)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleOpenItem(item, meta.href)}
                            className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-accent"
                          >
                            Lihat Detail
                            <ExternalLink className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus notifikasi"
                            onClick={() => void deleteMutation.mutateAsync(item.id)}
                            className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
