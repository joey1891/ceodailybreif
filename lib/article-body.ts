import sanitizeHtml from 'sanitize-html';

const htmlStart = /<(?:!doctype\b|\/?[a-z][\w:-]*(?:\s[^<>]*|\s*\/?)>)/i;
const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 기사 표준 서식의 클래스입니다. 모양은 app/article-body.css 에서 정합니다.
const FORMAT_CLASSES = [
  'article-container', 'lead-text', 'flow-box', 'box-title', 'highlight-red', 'conclusion',
  'table-responsive', 'spec-table', 'article-img', 'article-image-wrapper', 'article-image', 'image-caption', 'hashtags',
  // 이전 기사에서 사용한 서식
  'highlight', 'highlight-blue', 'flow-title', 'flow-list', 'flow-content', 'meta-header', 'meta-category', 'byline',
  'article-deck', 'section-title', 'body-list', 'data-source', 'k-beauty-content', 'table-container', 'analysis-box',
];
// 일반 글쓰기 편집기(Quill)가 만드는 클래스
const EDITOR_CLASSES = ['ql-align-center', 'ql-align-right', 'ql-align-justify', 'ql-indent-*', 'ql-video'];

const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp);base64,/i;
const COLOR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%/]+\)$/i, /^[a-z]{3,20}$/i];
const LENGTH = [/^(?:\d{1,3}(?:\.\d+)?(?:px|em|rem|%)?\s*){1,4}$/];

const bodyOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'div', 'section', 'article', 'span', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'b', 'em', 'i', 'u', 's', 'sup', 'sub', 'mark', 'blockquote', 'ol', 'ul', 'li',
    'a', 'img', 'figure', 'figcaption', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'pre', 'code', 'iframe',
  ],
  allowedAttributes: {
    '*': ['class', 'lang', 'dir', 'style'],
    iframe: ['src', 'title', 'allowfullscreen', 'loading'],
    a: ['href', 'title'], img: ['src', 'alt', 'width', 'height'],
    ol: ['start', 'reversed'], li: ['value', { name: 'data-list', values: ['ordered', 'bullet'] }],
    th: ['scope', 'colspan', 'rowspan'], td: ['colspan', 'rowspan'],
  },
  allowedClasses: { '*': [...FORMAT_CLASSES, ...EDITOR_CLASSES] },
  // 글꼴·글자 크기·줄 간격은 표준 서식으로 고정하고, 직접 지정한 색과 상자 모양만 남깁니다.
  allowedStyles: {
    '*': {
      color: COLOR, 'background-color': COLOR,
      'text-align': [/^(?:left|right|center|justify)$/],
      'font-weight': [/^(?:normal|bold|[1-9]00)$/], 'font-style': [/^italic$/],
      'text-decoration': [/^(?:underline|line-through)$/],
      padding: LENGTH, 'border-left': [/^\d{1,2}px solid (?:#[0-9a-f]{3,8}|[a-z]{3,20})$/i],
    },
  },
  allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com'],
  exclusiveFilter: (frame) => ((frame.tag === 'iframe' || frame.tag === 'img') && !frame.attribs.src) || (frame.tag === 'figcaption' && !frame.text.trim()),
  allowedSchemes: ['https', 'http', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['https', 'http', 'data'], iframe: ['https'] },
  allowProtocolRelative: false,
  nonTextTags: ['head', 'title', 'style', 'script', 'textarea', 'option', 'noscript', 'template', 'object', 'svg', 'math'],
  // The article title is already rendered as the page's H1.
  transformTags: {
    h1: 'h2',
    // 이전 기사에 직접 들어 있는 사진(data:)은 비트맵 형식만 허용합니다.
    img: (tagName, attribs) => {
      if (/^data:/i.test(attribs.src || '') && !DATA_IMAGE.test(attribs.src)) delete attribs.src;
      return { tagName, attribs };
    },
  },
};

const inline = (text: string) => escapeText(text)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/==(.+?)==/g, '<span class="highlight-red">$1</span>');
const looksLikeHeading = (block: string[]) => block.length === 1 && block[0].length <= 80 && !/^(?:>|#|[-*•]\s|\d+[.)]\s)/.test(block[0]) && !/[.!?。！？…:;,"'”’)\]]$/.test(block[0]);
const lines = (items: string[]) => items.map(inline).join('<br />');

// 다른 문서에서 복사한 서식 있는 글: 색과 상자 모양은 버리고 굵게·기울임·정렬만 남깁니다.
const { 'text-align': align, 'font-weight': weight, 'font-style': fontStyle, 'text-decoration': decoration } = bodyOptions.allowedStyles!['*'];
const copiedOptions: sanitizeHtml.IOptions = {
  ...bodyOptions,
  allowedStyles: { '*': { 'text-align': align, 'font-weight': weight, 'font-style': fontStyle, 'text-decoration': decoration } },
};

/** 태그가 없는 글을 표준 서식으로 바꿉니다: 첫 문단은 리드문, 짧은 한 줄은 소제목, 마지막 문단은 결론. */
function formatPlainText(text: string): string {
  const source = text.replace(/\r\n?/g, '\n');
  const blocks = source.split(/\n[\t ]*\n/.test(source) ? /\n[\t ]*\n+/ : /\n+/)
    .map((block) => block.split('\n').map((line) => line.trim()).filter(Boolean)).filter((block) => block.length);
  const parts = blocks.map((block, index) => {
    const first = block[0];
    const heading = block.length === 1 && first.match(/^(#{1,4})\s+(.+)$/);
    if (heading) { const tag = `h${Math.max(2, heading[1].length)}`; return { kind: 'heading', html: `<${tag}>${inline(heading[2])}</${tag}>` }; }
    if (block.every((line) => line.startsWith('>'))) {
      const content = block.map((line) => line.replace(/^>\s*/, ''));
      const title = content.length > 1 ? `<span class="box-title">${inline(content.shift()!)}</span>` : '';
      return { kind: 'box', html: `<div class="flow-box">${title}${lines(content)}</div>` };
    }
    for (const [tag, marker] of [['ul', /^[-*•]\s+/], ['ol', /^\d+[.)]\s+/]] as const) {
      if ((tag === 'ul' || block.length > 1) && block.every((line) => marker.test(line))) {
        return { kind: 'list', html: `<${tag}>${block.map((line) => `<li>${inline(line.replace(marker, ''))}</li>`).join('')}</${tag}>` };
      }
    }
    if (looksLikeHeading(block) && index < blocks.length - 1 && !looksLikeHeading(blocks[index + 1])) {
      return { kind: 'heading', html: `<h2>${inline(first)}</h2>` };
    }
    return { kind: 'text', html: lines(block) };
  });
  const paragraphs = parts.filter((part) => part.kind === 'text');
  const lead = paragraphs.length > 1 ? paragraphs[0] : undefined;
  const conclusion = paragraphs.length > 2 && parts.at(-1)?.kind === 'text' ? parts.at(-1) : undefined;
  return parts.map((part) => part.kind !== 'text' ? part.html
    : `<p${part === lead ? ' class="lead-text"' : part === conclusion ? ' class="conclusion"' : ''}>${part.html}</p>`).join('\n');
}

export function normalizeArticleBody(input: string | null | undefined, copied = false): string {
  const text = typeof input === 'string' ? input.trim() : '';
  if (!text) return '';
  const content = htmlStart.test(text) ? text : formatPlainText(text);
  const sanitized = sanitizeHtml(content, copied ? copiedOptions : bodyOptions).trim();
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

/** 유튜브·비메오 주소를 본문에 넣을 수 있는 재생 주소로 바꿉니다. */
export function videoEmbedUrl(input: string): string | undefined {
  try {
    const url = new URL(input.trim());
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    const parts = url.pathname.split('/').filter(Boolean);
    if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const id = host === 'youtu.be' ? parts[0] : url.searchParams.get('v') || (['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : '');
      return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube.com/embed/${id}` : undefined;
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = parts.find((part) => /^\d+$/.test(part));
      return id ? `https://player.vimeo.com/video/${id}` : undefined;
    }
  } catch { /* 주소가 아님 */ }
  return undefined;
}
