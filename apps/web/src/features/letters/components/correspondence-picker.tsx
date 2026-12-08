import { useEffect, useState } from 'react';
import { Link2, Search, X } from 'lucide-react';
import {
  CORRESPONDENCE_MIN_SEARCH_LENGTH,
  type CorrespondenceLetterType,
  type LetterRelationType,
} from '@dms/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useCorrespondenceSearchQuery } from '../api';

export interface SelectedCorrespondenceLink {
  replyToLetterType: CorrespondenceLetterType;
  replyToLetterId: number;
  relationType: LetterRelationType;
  label: string;
}

export interface CorrespondencePickerProps {
  value: SelectedCorrespondenceLink | null;
  onChange: (next: SelectedCorrespondenceLink | null) => void;
}

export function CorrespondencePicker({ value, onChange }: CorrespondencePickerProps) {
  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(rawQuery.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [rawQuery]);

  const searchQuery = useCorrespondenceSearchQuery(debouncedQuery);

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <Link2 className="h-3.5 w-3.5 text-primary" />
        <span>Tautan Rantai Korespondensi (Opsional)</span>
      </div>

      {value ? (
        <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium text-foreground">{value.label}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0"
              aria-label="Hapus tautan surat induk"
              onClick={() => onChange(null)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="corr-relation" className="text-xs">
              Jenis Relasi
            </Label>
            <Select
              id="corr-relation"
              className="h-8 max-w-[180px] text-xs"
              value={value.relationType}
              onChange={(e) =>
                onChange({
                  ...value,
                  relationType: e.target.value as LetterRelationType,
                })
              }
            >
              <option value="reply">Balasan</option>
              <option value="follow_up">Tindak Lanjut</option>
              <option value="revision">Revisi</option>
            </Select>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={rawQuery}
              onChange={(e) => setRawQuery(e.target.value)}
              placeholder={`Ketik minimal ${CORRESPONDENCE_MIN_SEARCH_LENGTH} karakter (nomor/perihal/instansi/NIM)...`}
              className="h-8 pl-8 text-xs"
            />
          </div>

          {debouncedQuery.length > 0 && debouncedQuery.length < CORRESPONDENCE_MIN_SEARCH_LENGTH ? (
            <p className="text-[11px] text-muted-foreground">
              Ketik minimal {CORRESPONDENCE_MIN_SEARCH_LENGTH} karakter untuk mulai mencari.
            </p>
          ) : null}

          {searchQuery.isFetching ? (
            <p className="text-[11px] text-muted-foreground">Mencari surat terkait...</p>
          ) : null}

          {searchQuery.data && searchQuery.data.length > 0 ? (
            <ul className="max-h-40 space-y-1 overflow-y-auto rounded border border-border bg-card p-1">
              {searchQuery.data.map((opt) => (
                <li key={`${opt.letterType}:${opt.id}`}>
                  <button
                    type="button"
                    className="w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent"
                    onClick={() => {
                      onChange({
                        replyToLetterType: opt.letterType,
                        replyToLetterId: opt.id,
                        relationType: 'reply',
                        label: opt.label,
                      });
                      setRawQuery('');
                      setDebouncedQuery('');
                    }}
                  >
                    <div className="font-medium text-foreground">{opt.label}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Unit {opt.unitCode} • {opt.date} • {opt.status}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : debouncedQuery.length >= CORRESPONDENCE_MIN_SEARCH_LENGTH &&
            !searchQuery.isFetching ? (
            <p className="text-[11px] text-muted-foreground">
              Tidak ditemukan surat yang cocok dalam ruang lingkup akses Anda.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
