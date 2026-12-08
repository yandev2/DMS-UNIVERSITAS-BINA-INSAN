import { Link } from '@tanstack/react-router';
import { ArrowDownLeft, ArrowUpRight, GitBranch, Lock } from 'lucide-react';
import type { CorrespondenceLetterType, LetterRelationType } from '@dms/shared';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export interface TimelineNodeItem {
  letterType: CorrespondenceLetterType;
  id: number;
  uuid: string | null;
  number: string | null;
  subject: string;
  counterparty: string;
  date: string;
  status: string;
  unitName: string;
  relationType: LetterRelationType | null;
  replyToLetterType: CorrespondenceLetterType | null;
  replyToLetterId: number | null;
  masked: boolean;
}

const RELATION_LABEL: Record<LetterRelationType, string> = {
  reply: 'Balasan',
  follow_up: 'Tindak Lanjut',
  revision: 'Revisi',
};

export interface CorrespondenceTimelineProps {
  items: readonly TimelineNodeItem[];
  currentType: CorrespondenceLetterType;
  currentId: number;
}

export function CorrespondenceTimeline({
  items,
  currentType,
  currentId,
}: CorrespondenceTimelineProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-primary" />
          <span>Rantai Korespondensi Dua Arah ({items.length} surat)</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="relative space-y-3 border-l border-border pl-5">
          {items.map((node) => {
            const isCurrent = node.letterType === currentType && node.id === currentId;
            const isIncoming = node.letterType === 'incoming_letter';
            const relText = node.relationType ? RELATION_LABEL[node.relationType] : 'Surat Awal';

            return (
              <li
                key={`${node.letterType}:${node.id}`}
                className={`relative rounded-lg border p-3 text-sm ${
                  isCurrent
                    ? 'border-primary bg-primary/5'
                    : node.masked
                      ? 'border-dashed border-border bg-muted/40'
                      : 'border-border bg-card'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[27px] top-4 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] ${
                    node.masked
                      ? 'border-muted-foreground/40 bg-muted text-muted-foreground'
                      : isIncoming
                        ? 'border-info-border bg-info-bg text-info-fg'
                        : 'border-success-border bg-success-bg text-success-fg'
                  }`}
                >
                  {node.masked ? (
                    <Lock className="h-3 w-3" />
                  ) : isIncoming ? (
                    <ArrowDownLeft className="h-3 w-3" />
                  ) : (
                    <ArrowUpRight className="h-3 w-3" />
                  )}
                </span>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge
                      label={isIncoming ? 'Surat Masuk' : 'Surat Keluar'}
                      tone={isIncoming ? 'info' : 'success'}
                    />
                    <StatusBadge label={relText} tone="neutral" />
                    {isCurrent ? <StatusBadge label="Sedang Dibuka" tone="warning" /> : null}
                  </div>
                  <span className="text-xs text-muted-foreground">{node.date}</span>
                </div>

                <div className="mt-1.5 font-medium text-foreground">
                  {node.masked ? (
                    <span className="italic text-muted-foreground">{node.subject}</span>
                  ) : isCurrent ? (
                    <span>{node.subject}</span>
                  ) : isIncoming ? (
                    <Link
                      to="/admin/letters/incoming/$id"
                      params={{ id: String(node.id) }}
                      className="text-primary hover:underline"
                    >
                      {node.subject}
                    </Link>
                  ) : (
                    <Link
                      to="/admin/letters/outgoing/$id"
                      params={{ id: String(node.id) }}
                      className="text-primary hover:underline"
                    >
                      {node.subject}
                    </Link>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                  <span>Nomor: {node.number ?? 'Belum bernomor'}</span>
                  <span>
                    {isIncoming ? 'Pengirim' : 'Tujuan'}: {node.counterparty}
                  </span>
                  <span>Unit: {node.unitName}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
