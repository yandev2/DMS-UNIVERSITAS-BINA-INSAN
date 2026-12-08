import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { closeDialogSmoothly } from '@/lib/dialog-motion';
import { cn } from '@/lib/utils';

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Kelas lebar dialog, default `max-w-3xl`. */
  widthClassName?: string;
}

/**
 * Modal form create/edit/filter terpusat berbasis elemen native `<dialog>`.
 * Masuk: smooth fade + slight lift/scale.
 * Keluar: pure smooth fade-out (160ms) sambil menjaga snapshot konten agar tidak kosong mendadak.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  widthClassName = 'max-w-3xl',
}: FormDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [rendered, setRendered] = useState(open);

  // Simpan snapshot judul/deskripsi/konten saat open agar tidak hilang seketika saat fade-out
  const lastContentRef = useRef<{ title: string; description?: string; children: ReactNode }>({
    title,
    description,
    children,
  });
  if (open) {
    lastContentRef.current = { title, description, children };
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setRendered(true);
      dialog.removeAttribute('data-closing');
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      void closeDialogSmoothly(dialog);
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      onOpenChange(false);
    };

    const handleClose = () => {
      dialog.removeAttribute('data-closing');
      setRendered(false);
      onOpenChange(false);
    };

    // Light-dismiss klik di luar kotak modal
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onOpenChange(false);
      }
      pressedOutside = false;
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onOpenChange]);

  const activeContent = open ? { title, description, children } : lastContentRef.current;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={cn(
        'max-h-[90vh] w-full overflow-y-auto rounded-lg border border-border bg-card p-0 text-card-foreground shadow-xl',
        widthClassName,
      )}
    >
      {rendered ? (
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div>
              <h2 id={titleId} className="text-base font-semibold leading-tight">
                {activeContent.title}
              </h2>
              {activeContent.description ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{activeContent.description}</p>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Tutup form"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          {activeContent.children}
        </div>
      ) : null}
    </dialog>
  );
}
