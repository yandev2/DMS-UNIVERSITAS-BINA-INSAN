import { useEffect, useState, type ReactNode } from 'react';
import Placeholder from '@tiptap/extension-placeholder';
import TextAlign from '@tiptap/extension-text-align';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const ALIGN_CLASS_MAP: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};

/**
 * Ekstensi TextAlign berbasis class Tailwind (tanpa inline `style`)
 * agar 100% kompatibel dengan Sanitizer API bawaan browser dan CSP ketat.
 */
const ClassTextAlign = TextAlign.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          textAlign: {
            default: this.options.defaultAlignment,
            parseHTML: (element) => {
              const cls = element.getAttribute('class') ?? '';
              if (cls.includes('text-center')) return 'center';
              if (cls.includes('text-right')) return 'right';
              if (cls.includes('text-justify')) return 'justify';
              if (cls.includes('text-left')) return 'left';
              return element.style.textAlign || this.options.defaultAlignment;
            },
            renderHTML: (attributes) => {
              const align = attributes.textAlign as string | undefined;
              if (!align || align === this.options.defaultAlignment) {
                return {};
              }
              const className = ALIGN_CLASS_MAP[align];
              return className ? { class: className } : {};
            },
          },
        },
      },
    ];
  },
});

export interface RichTextEditorProps {
  id?: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minHeightClassName?: string;
  className?: string;
}

function ToolbarButton({
  active = false,
  disabled = false,
  title,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => {
        // Cegah hilangnya seleksi teks di editor saat mengklik tombol toolbar
        e.preventDefault();
      }}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 w-7 items-center justify-center rounded-md text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
        active
          ? 'bg-primary text-primary-foreground shadow-2xs'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />;
}

/**
 * Rich Text Editor terpusat berbasis TipTap v3 (ProseMirror).
 * Mendukung heading, cetak tebal/miring/garis bawah/coret, perataan teks,
 * daftar berpoin/bernomor, kutipan, garis pemisah, tautan aman (http/https), serta undo/redo.
 */
export function RichTextEditor({
  id,
  value,
  onChange,
  placeholder = 'Tuliskan isi lengkap berita atau uraian kegiatan...',
  disabled = false,
  minHeightClassName = 'min-h-[200px]',
  className,
}: RichTextEditorProps) {
  const [linkBarOpen, setLinkBarOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          protocols: ['http', 'https'],
          HTMLAttributes: {
            rel: 'noopener noreferrer nofollow',
            target: '_blank',
          },
        },
      }),
      ClassTextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: value || '',
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        role: 'textbox',
        'aria-multiline': 'true',
        class: cn('dms-richtext px-3.5 py-3 focus:outline-none', minHeightClassName),
      },
    },
    onUpdate: ({ editor: current }) => {
      const plain = current.getText().trim();
      onChange(plain.length === 0 ? '' : current.getHTML());
    },
  });

  // Sinkronkan status editable saat prop disabled berubah
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  // Sinkronkan ketika nilai di-reset atau diisi dari luar (mis. reset form / muat data edit)
  useEffect(() => {
    if (!editor) return;
    const currentHtml = editor.getText().trim().length === 0 ? '' : editor.getHTML();
    if (value !== currentHtml) {
      editor.commands.setContent(value || '', { emitUpdate: false });
    }
  }, [editor, value]);

  const openLinkBar = () => {
    if (!editor) return;
    const existing = (editor.getAttributes('link').href as string | undefined) ?? '';
    setLinkUrl(existing);
    setLinkError(null);
    setLinkBarOpen((prev) => !prev);
  };

  const applyLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkBarOpen(false);
      setLinkError(null);
      return;
    }

    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setLinkError('Tautan hanya mengizinkan protokol http:// atau https://.');
        return;
      }
      editor.chain().focus().extendMarkRange('link').setLink({ href: parsed.toString() }).run();
      setLinkBarOpen(false);
      setLinkError(null);
    } catch {
      setLinkError('Format alamat URL tautan tidak valid.');
    }
  };

  const plainText = editor ? editor.getText().trim() : '';
  const charCount = plainText.length;
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  return (
    <div
      className={cn(
        'overflow-hidden rounded-md border border-input bg-background shadow-xs transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40',
        disabled && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      {/* Toolbar Pemformatan */}
      <div
        role="toolbar"
        aria-label="Alat pemformatan teks berita"
        className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 px-2 py-1.5"
      >
        <ToolbarButton
          title="Urungkan (Ctrl+Z)"
          disabled={!editor || disabled || !editor.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Ulangi (Ctrl+Y)"
          disabled={!editor || disabled || !editor.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title="Paragraf Normal"
          active={Boolean(editor?.isActive('paragraph'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().setParagraph().run()}
        >
          <Pilcrow className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Subjudul Besar (H2)"
          active={Boolean(editor?.isActive('heading', { level: 2 }))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Subjudul Kecil (H3)"
          active={Boolean(editor?.isActive('heading', { level: 3 }))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 className="h-3.5 w-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title="Tebal (Ctrl+B)"
          active={Boolean(editor?.isActive('bold'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Miring (Ctrl+I)"
          active={Boolean(editor?.isActive('italic'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Garis Bawah (Ctrl+U)"
          active={Boolean(editor?.isActive('underline'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Coret"
          active={Boolean(editor?.isActive('strike'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title="Rata Kiri"
          active={Boolean(editor?.isActive({ textAlign: 'left' }))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().setTextAlign('left').run()}
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Rata Tengah"
          active={Boolean(editor?.isActive({ textAlign: 'center' }))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().setTextAlign('center').run()}
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Rata Kanan"
          active={Boolean(editor?.isActive({ textAlign: 'right' }))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().setTextAlign('right').run()}
        >
          <AlignRight className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Rata Kiri-Kanan (Justify)"
          active={Boolean(editor?.isActive({ textAlign: 'justify' }))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title="Daftar Poin"
          active={Boolean(editor?.isActive('bulletList'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Daftar Bernomor"
          active={Boolean(editor?.isActive('orderedList'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Kutipan (Blockquote)"
          active={Boolean(editor?.isActive('blockquote'))}
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Garis Pemisah"
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
        >
          <Minus className="h-3.5 w-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title="Sisipkan / Ubah Tautan"
          active={linkBarOpen || Boolean(editor?.isActive('link'))}
          disabled={!editor || disabled}
          onClick={openLinkBar}
        >
          <Link2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        {editor?.isActive('link') ? (
          <ToolbarButton
            title="Hapus Tautan"
            disabled={disabled}
            onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run();
              setLinkBarOpen(false);
            }}
          >
            <Unlink className="h-3.5 w-3.5" />
          </ToolbarButton>
        ) : null}
        <ToolbarButton
          title="Bersihkan Format"
          disabled={!editor || disabled}
          onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
        >
          <RemoveFormatting className="h-3.5 w-3.5" />
        </ToolbarButton>
      </div>

      {/* Inline Bar Input Tautan (tanpa window.prompt) */}
      {linkBarOpen ? (
        <div className="dms-animate-popover flex flex-wrap items-center gap-2 border-b border-border bg-muted/25 px-2.5 py-2">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => {
              setLinkUrl(e.target.value);
              if (linkError) setLinkError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              } else if (e.key === 'Escape') {
                setLinkBarOpen(false);
              }
            }}
            placeholder="https://univbinainsan.ac.id/..."
            className="h-7 min-w-[200px] flex-1 rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="button"
            onClick={applyLink}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Check className="h-3.5 w-3.5" />
            Terapkan
          </button>
          <button
            type="button"
            onClick={() => {
              setLinkBarOpen(false);
              setLinkError(null);
            }}
            aria-label="Tutup panel tautan"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          {linkError ? <p className="w-full text-[11px] text-destructive">{linkError}</p> : null}
        </div>
      ) : null}

      {/* Area Ketik Utama */}
      <div className="max-h-[420px] overflow-y-auto">
        <EditorContent editor={editor} />
      </div>

      {/* Status Bar Ringkas */}
      <div className="flex items-center justify-between border-t border-border/70 bg-muted/20 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span>Mendukung format paragraf, subjudul, daftar, kutipan, dan tautan.</span>
        <span className="tabular-nums">
          {wordCount} kata • {charCount} karakter
        </span>
      </div>
    </div>
  );
}
