export const ALLOWED_RICH_TEXT_ELEMENTS = new Set([
  'p',
  'br',
  'h2',
  'h3',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'a',
  'code',
  'pre',
]);

export const ALLOWED_ALIGN_CLASSES = new Set([
  'text-left',
  'text-center',
  'text-right',
  'text-justify',
]);

const STRIP_WITH_CONTENT_TAGS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'textarea',
];

const VOID_ELEMENTS = new Set(['br', 'hr']);

const ALIGNABLE_ELEMENTS = new Set(['p', 'h2', 'h3']);

export function looksLikeRichHtml(value: string): boolean {
  return /<\/?(p|h[1-6]|ul|ol|li|strong|em|u|s|blockquote|br|hr|a|code|pre)\b/i.test(value);
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function isSafeHref(rawHref: string): boolean {
  const decoded = decodeBasicEntities(rawHref);
  // Buang karakter kontrol/spasi tersembunyi (mis. `java\tscript:`) sebelum memeriksa skema URL
  // eslint-disable-next-line no-control-regex
  const compact = decoded.replace(/[\u0000-\u0020]+/g, '').trim();
  if (!compact) {
    return false;
  }
  if (compact.startsWith('//')) {
    return false;
  }
  if (compact.startsWith('#') || compact.startsWith('/')) {
    return true;
  }
  return /^https?:\/\//i.test(compact) || /^mailto:/i.test(compact);
}

function extractAttributes(rawAttrs: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const attrRegex =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const name = (match[1] ?? '').toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    if (name && !attrs.has(name)) {
      attrs.set(name, val);
    }
  }
  return attrs;
}

/**
 * Sanitasi HTML berbasis allowlist murni JS agar aman dipakai saat SSR Node.js
 * sekaligus menjadi lapisan pertama sebelum browser DOM Sanitizer API / DOMPurify.
 */
export function sanitizeRichTextHtml(dirtyHtml: string): string {
  if (!dirtyHtml) {
    return '';
  }

  let cleaned = dirtyHtml.replace(/<!--[\s\S]*?-->/g, '');

  for (const dangerousTag of STRIP_WITH_CONTENT_TAGS) {
    const pairRegex = new RegExp(
      `<${dangerousTag}\\b[^>]*>[\\s\\S]*?<\\/${dangerousTag}\\s*>`,
      'gi',
    );
    cleaned = cleaned.replace(pairRegex, '');
    const unclosedOrSelfClosingRegex = new RegExp(`<\\/?${dangerousTag}\\b[^>]*>`, 'gi');
    cleaned = cleaned.replace(unclosedOrSelfClosingRegex, '');
  }

  return cleaned.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g,
    (_full, slash, rawTag, rawAttrs) => {
      const tag = String(rawTag).toLowerCase();
      const isClosing = slash === '/';

      if (!ALLOWED_RICH_TEXT_ELEMENTS.has(tag)) {
        return '';
      }

      if (isClosing) {
        return VOID_ELEMENTS.has(tag) ? '' : `</${tag}>`;
      }

      const attrs = extractAttributes(String(rawAttrs ?? ''));
      const safeAttrs: string[] = [];

      if (ALIGNABLE_ELEMENTS.has(tag)) {
        const classAttr = attrs.get('class');
        if (classAttr) {
          const safeClasses = classAttr
            .split(/\s+/)
            .filter((token) => ALLOWED_ALIGN_CLASSES.has(token));
          if (safeClasses.length > 0) {
            safeAttrs.push(`class="${escapeHtmlAttribute(safeClasses.join(' '))}"`);
          }
        }
      }

      if (tag === 'a') {
        const href = attrs.get('href')?.trim();
        if (href && isSafeHref(href)) {
          safeAttrs.push(`href="${escapeHtmlAttribute(decodeBasicEntities(href))}"`);
          safeAttrs.push('target="_blank"');
          safeAttrs.push('rel="noopener noreferrer nofollow"');
        }
      }

      const serializedAttrs = safeAttrs.length > 0 ? ` ${safeAttrs.join(' ')}` : '';
      return `<${tag}${serializedAttrs}>`;
    },
  );
}
