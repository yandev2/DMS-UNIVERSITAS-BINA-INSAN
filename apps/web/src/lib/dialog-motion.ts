/**
 * Helper terpusat untuk animasi pure fade-out native `<dialog>`.
 * Dialog tetap dalam kondisi `[open]` di top-layer selama fade-out (160ms) melalui
 * atribut `[data-closing]` sehingga 100% halus tanpa kedipan atau loncatan di semua browser
 * (Chrome, Edge, Firefox, Safari). Setelah opacity mencapai 0, barulah `.close()` dipanggil.
 */
export async function closeDialogSmoothly(dialog: HTMLDialogElement | null): Promise<void> {
  if (!dialog || !dialog.open) return;
  if (dialog.hasAttribute('data-closing')) return;

  const prefersReducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const durationMs = prefersReducedMotion ? 85 : 165;

  dialog.setAttribute('data-closing', '');
  // Pastikan browser memulai transisi CSS pada frame saat ini
  void dialog.offsetWidth;

  await new Promise<void>((resolve) => {
    window.setTimeout(resolve, durationMs);
  });

  // Jika pengguna membuka kembali dialog sebelum fade-out selesai, batalkan close
  if (!dialog.hasAttribute('data-closing')) return;
  dialog.removeAttribute('data-closing');

  if (dialog.open) {
    dialog.close();
  }
}
