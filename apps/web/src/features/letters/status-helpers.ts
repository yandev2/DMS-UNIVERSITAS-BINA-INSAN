import type { IncomingLetterStatus, LetterPriority, OutgoingLetterStatus } from '@dms/shared';
import type { StatusTone } from '@/components/shared/status-badge';

export function incomingStatusMeta(status: IncomingLetterStatus): {
  label: string;
  tone: StatusTone;
} {
  if (status === 'completed') {
    return { label: 'Selesai Disposisi', tone: 'success' };
  }
  return { label: 'Dalam Disposisi', tone: 'info' };
}

export function priorityMeta(priority: LetterPriority): { label: string; tone: StatusTone } {
  switch (priority) {
    case 'rahasia':
      return { label: 'Rahasia', tone: 'danger' };
    case 'segera':
      return { label: 'Segera', tone: 'warning' };
    case 'penting':
      return { label: 'Penting', tone: 'info' };
    default:
      return { label: 'Biasa', tone: 'neutral' };
  }
}

export function outgoingStatusMeta(status: OutgoingLetterStatus): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case 'pending_humas':
      return { label: 'Menunggu Review Humas', tone: 'info' };
    case 'revision':
      return { label: 'Perlu Revisi', tone: 'warning' };
    case 'waiting_signature':
      return { label: 'Menunggu TTD Basah', tone: 'warning' };
    case 'published':
      return { label: 'Terbit / Arsip Resmi', tone: 'success' };
    case 'rejected':
      return { label: 'Ditolak', tone: 'danger' };
  }
}

export function recipientStepStatusMeta(status: string): { label: string; tone: StatusTone } {
  if (status === 'read') return { label: 'Sudah Dibaca', tone: 'success' };
  if (status === 'unread') return { label: 'Giliran Aktif (Belum Dibaca)', tone: 'warning' };
  return { label: 'Menunggu Giliran', tone: 'neutral' };
}

export function formatDateTimeId(val: string | Date | null | undefined): string {
  if (!val) return '-';
  const d = typeof val === 'string' ? new Date(val) : val;
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
