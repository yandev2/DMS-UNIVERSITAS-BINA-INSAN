import { useEffect, useMemo, useRef } from 'react';
import {
  ALLOWED_ALIGN_CLASSES,
  ALLOWED_RICH_TEXT_ELEMENTS,
  looksLikeRichHtml,
  sanitizeRichTextHtml,
} from '@/lib/html-sanitizer';
import { cn } from '@/lib/utils';

const ALLOWED_ELEMENTS = Array.from(ALLOWED_RICH_TEXT_ELEMENTS);

const ALLOWED_ATTRIBUTES = ['href', 'target', 'rel', 'class'] as const;

const SAFE_ALIGN_CLASSES = ALLOWED_ALIGN_CLASSES;

type DomPurifyLike = {
  sanitize: (dirty: string, cfg?: Record<string, unknown>) => string;
};

let domPurifyPromise: Promise<DomPurifyLike> | null = null;

function loadDOMPurify(): Promise<DomPurifyLike> {
  domPurifyPromise ??= import('dompurify').then(
    (mod) => (mod.default ?? mod) as unknown as DomPurifyLike,
  );
  return domPurifyPromise;
}

function hardenRenderedNodes(root: HTMLElement): void {
  // Pastikan hanya class alignment aman yang dipertahankan dan semua tautan aman (http/https)
  for (const el of root.querySelectorAll<HTMLElement>('[class]')) {
    const safeClasses = Array.from(el.classList).filter((c) => SAFE_ALIGN_CLASSES.has(c));
    if (safeClasses.length > 0) {
      el.className = safeClasses.join(' ');
    } else {
      el.removeAttribute('class');
    }
  }

  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = link.getAttribute('href')?.trim() ?? '';
    if (!/^https?:\/\//i.test(href)) {
      link.removeAttribute('href');
    } else {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer nofollow');
    }
  }
}

export interface RichTextContentProps {
  content: string;
  article?: boolean;
  className?: string;
}

/**
 * Renderer HTML rich text yang aman dari XSS.
 * Menggunakan native Sanitizer API (`Element.prototype.setHTML`) bila tersedia,
 * dengan fallback code-split DOMPurify sesuai standar keamanan web modern.
 * Tetap kompatibel mundur untuk konten berita lama berformat teks polos.
 */
export function RichTextContent({ content, article = true, className }: RichTextContentProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const looksLikeHtml = looksLikeRichHtml(content);
  const ssrSafeHtml = useMemo(
    () => (looksLikeHtml ? sanitizeRichTextHtml(content) : ''),
    [content, looksLikeHtml],
  );

  useEffect(() => {
    if (!looksLikeHtml) return;
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;

    const renderSafeHtml = async () => {
      const sanitizerHost = el as HTMLElement & {
        setHTML?: (
          input: string,
          options?: { sanitizer?: { elements: readonly string[]; attributes: readonly string[] } },
        ) => void;
      };

      if ('setHTML' in Element.prototype && typeof sanitizerHost.setHTML === 'function') {
        sanitizerHost.setHTML(content, {
          sanitizer: {
            elements: ALLOWED_ELEMENTS,
            attributes: ALLOWED_ATTRIBUTES,
          },
        });
        hardenRenderedNodes(el);
        return;
      }

      const DOMPurify = await loadDOMPurify();
      if (cancelled || !containerRef.current) return;
      containerRef.current.innerHTML = DOMPurify.sanitize(content, {
        ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
        ALLOWED_ATTR: [...ALLOWED_ATTRIBUTES],
        ALLOW_ARIA_ATTR: false,
        ALLOW_DATA_ATTR: false,
        KEEP_CONTENT: false,
      });
      hardenRenderedNodes(containerRef.current);
    };

    void renderSafeHtml();

    return () => {
      cancelled = true;
    };
  }, [content, looksLikeHtml]);

  if (!looksLikeHtml) {
    return (
      <div
        className={cn(
          'whitespace-pre-wrap leading-relaxed text-foreground',
          article ? 'text-sm sm:text-[15px]' : 'text-xs',
          className,
        )}
      >
        {content}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn('dms-richtext', article && 'dms-richtext-article', className)}
      dangerouslySetInnerHTML={{ __html: ssrSafeHtml }}
    />
  );
}
