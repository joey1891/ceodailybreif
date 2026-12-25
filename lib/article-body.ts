import sanitizeHtml from 'sanitize-html';

const htmlStart = /<(?:!doctype\b|\/?[a-z][\w:-]*(?:\s[^<>]*|\s*\/?)>)/i;
const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const bodyOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'div', 'section', 'article', 'span', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'b', 'em', 'i', 'u', 's', 'sup', 'sub', 'mark', 'blockquote', 'ol', 'ul', 'li',
    'a', 'img', 'figure', 'figcaption', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'pre', 'code',
  ],
  allowedAttributes: {
    '*': ['class', 'lang', 'dir'],
    a: ['href', 'title'], img: ['src', 'alt', 'width', 'height'],
    ol: ['start', 'reversed'], li: ['value', { name: 'data-list', values: ['ordered', 'bullet'] }],
    th: ['scope', 'colspan', 'rowspan'], td: ['colspan', 'rowspan'],
  },
  allowedClasses: { '*': ['ql-align-center', 'ql-align-right', 'ql-align-justify'] },
  allowedSchemes: ['https', 'http', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['https', 'http'] },
  allowProtocolRelative: false,
  nonTextTags: ['head', 'title', 'style', 'script', 'textarea', 'option', 'noscript', 'template', 'iframe', 'object', 'svg', 'math'],
  // The article title is already rendered as the page's H1.
  transformTags: { h1: 'h2' },
};

export function normalizeArticleBody(input: string | null | undefined): string {
  const text = typeof input === 'string' ? input.trim() : '';
  if (!text) return '';
  const content = htmlStart.test(text) ? text : text.replace(/\r\n?/g, '\n').split(/\n[\t ]*\n+/)
    .map((paragraph) => `<p>${escapeText(paragraph).replace(/\n/g, '<br />')}</p>`).join('\n');
  const sanitized = sanitizeHtml(content, bodyOptions).trim();
  return /^(?:\s|<\/?(?:p|div|span)>|<br\s*\/?>|&nbsp;)*$/i.test(sanitized) ? '' : sanitized;
}

export function absoluteArticleImage(src: unknown, origin: string): string | undefined {
  if (typeof src !== 'string' || !src.trim()) return undefined;
  try {
    const url = new URL(src.trim(), origin);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return undefined;
    url.hash = '';
    return url.href;
  } catch { return undefined; }
}

export function firstBodyImage(cleanHtml: string, origin: string): string | undefined {
  return bodyImageUrls(cleanHtml, origin, 1)[0];
}

export function bodyImageUrls(cleanHtml: string, origin: string, limit = 20): string[] {
  const images = new Set<string>();
  sanitizeHtml(cleanHtml, {
    ...bodyOptions,
    onOpenTag(name, attributes) {
      if (name !== 'img' || images.size >= limit) return;
      const url = absoluteArticleImage(attributes.src, origin);
      if (url) images.add(url);
    },
  });
  return [...images];
}
