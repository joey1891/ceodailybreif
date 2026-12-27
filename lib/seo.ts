// SEO 공통 상수와 도우미 함수 (서버·클라이언트 공용)

export const SITE_URL = 'https://www.ceodailybrief.com';
export const SITE_NAME = 'CEO Daily Brief';
export const SITE_DESCRIPTION =
  'CEO Daily Brief covers South Korean business, markets, public policy, technology and culture with news and analysis for global readers.';
export const LOGO_URL =
  'https://inpfhtkdghdidkbgtrzj.supabase.co/storage/v1/object/public/logo/image.png';
export const DEFAULT_OG_IMAGE =
  'https://inpfhtkdghdidkbgtrzj.supabase.co/storage/v1/object/public/article_images/thumb.jpg';

// 기사 페이지가 지원하는 언어 (en = 원문)
export const LANG_CODES = ['en', 'ko', 'ja', 'zh-CN', 'ru', 'mn', 'vi'] as const;

export type Article = {
  id: string;
  article_no?: number | null; // 기사 번호 (짧은 주소용, DB에서 자동으로 매김)
  title: string;
  content?: string | null;
  category: string;
  image_url?: string | null;
  image_alt?: string | null;
  image_caption?: string | null;
  seo_description?: string | null;
  author_name?: string | null;
  author_url?: string | null;
  author_department?: string | null;
  author_email?: string | null;
  author_phone?: string | null;
  source_language?: 'en' | null;
  url_slug?: string | null;
  ai_translated_languages?: string[] | null;
  source_urls?: string[] | null;
  author_bio?: string | null;
  author_image_url?: string | null;
  created_at: string;
  published_at?: string | null;
  updated_at?: string | null;
  hashtags?: string | null;
  translations?: Record<string, Record<string, unknown>> | null;
  profile_banner_url?: string | null;
  profile_banner_alt?: string | null;
  profile_banner_visible?: boolean | null;
  profile_banner_link?: string | null;
  profile_banner_has_text?: boolean | null;
  profile_banner_text?: string | null;
  profile_banner_text_x?: number | null;
  profile_banner_text_y?: number | null;
  profile_banner_text_w?: number | null;
  profile_banner_text_h?: number | null;
  subscribe_banner_url?: string | null;
  subscribe_banner_alt?: string | null;
  subscribe_banner_visible?: boolean | null;
  subscribe_banner_link?: string | null;
  subscribe_banner_has_text?: boolean | null;
  subscribe_banner_text?: string | null;
  subscribe_banner_text_x?: number | null;
  subscribe_banner_text_y?: number | null;
  subscribe_banner_text_w?: number | null;
  subscribe_banner_text_h?: number | null;
  allow_comments?: boolean | null;
};

export const firstPublished = (article: Pick<Article, 'published_at' | 'created_at'>) => article.published_at || article.created_at;
export const articleModified = (article: Pick<Article, 'published_at' | 'created_at' | 'updated_at'>) => {
  const published = firstPublished(article);
  return article.updated_at && Date.parse(article.updated_at) >= Date.parse(published) ? article.updated_at : published;
};

export function publicHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

export type Ad = {
  id: number;
  position: string;
  image_url?: string | null;
  link_url?: string | null;
  alt_text?: string | null;
  is_youtube?: boolean | null;
  youtube_id?: string | null;
  autoplay?: boolean | null;
  is_visible?: boolean | null;
  youtube_scale?: number | null;
  description?: string | null;
  file_url?: string | null;
  has_text?: boolean | null;
  text_content?: string | null;
  text_x?: number | null;
  text_y?: number | null;
  text_w?: number | null;
  text_h?: number | null;
};

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getDisplayText(field: unknown): string {
  if (typeof field === 'string') return field;
  if (field && typeof field === 'object') {
    const obj = field as Record<string, unknown>;
    const v = obj.en ?? obj.ko ?? Object.values(obj)[0];
    return typeof v === 'string' ? v : '';
  }
  return '';
}

// HTML 태그를 제거하고 공백을 정리한 순수 텍스트 (meta description 용)
export function stripHtml(html: string | null | undefined, max = 160): string {
  const text = String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, ' ')
    .replace(/<(style|script|title|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

// 영문 제목 → 주소용 문자열 (예: "hair-rollers-in-public-the-confident-pragmatism")
//  - 맨 앞의 [Editorial], [Op-Ed] 같은 머리말은 뺍니다.
//  - 영어·숫자만 남기고 나머지는 '-' 로 바꾸며, 60자 안에서 단어 단위로 자릅니다.
export function slugify(title: unknown, maxLen = 60): string {
  let s = getDisplayText(title)
    .replace(/^\s*(\[[^\]]*\]\s*)+/, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`"“”]/g, '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1') // 5,000 → 5000
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (s.length > maxLen) {
    s = s.slice(0, maxLen);
    const cut = s.lastIndexOf('-');
    if (cut > 20) s = s.slice(0, cut);
    s = s.replace(/-+$/, '');
  }
  return s;
}

type ArticleRef = Pick<Article, 'id' | 'title' | 'article_no' | 'source_language' | 'url_slug'>;
export const ARTICLE_REF_COLUMNS = 'id, article_no, title, source_language, url_slug';
export const ORIGINAL_LANGUAGE = 'en';
export const originalLanguage = (article: Pick<Article, 'source_language'>) => article.source_language || ORIGINAL_LANGUAGE;

// 기사 주소: /article/15/hair-rollers-in-public-…  (번호가 없으면 예전 방식 /article/UUID)
export function articlePath(article: ArticleRef, lang?: string): string {
  const original = ORIGINAL_LANGUAGE;
  const query = lang && lang !== original ? `?lang=${encodeURIComponent(lang)}` : '';
  if (article.article_no == null) return `/article/${article.id}${query}`;
  const slug = article.url_slug ?? slugify(article.title);
  return `/article/${article.article_no}${slug ? `/${slug}` : ''}${query}`;
}

export function articleUrl(article: ArticleRef, lang?: string): string {
  return SITE_URL + articlePath(article, lang);
}

// 번역본이 DB에 실제로 저장된 언어 목록 (자동번역은 제외 → 검색엔진에 중복/저품질로 보이지 않게)
export function storedLanguages(article: Pick<Article, 'translations' | 'source_language'>): string[] {
  const t = article.translations || {};
  const original = ORIGINAL_LANGUAGE;
  return [original, ...LANG_CODES.filter((code) => {
    if (code === original) return false;
    const entry = t[code] as Record<string, unknown> | undefined;
    return Boolean(
      entry && entry.review_status !== 'machine' &&
        typeof entry.title === 'string' && entry.title.trim() &&
        typeof entry.content === 'string' && entry.content.trim()
    );
  })];
}

export function resolveArticleLanguage(article: Pick<Article, 'translations' | 'source_language'>, requested?: string) {
  const langs = storedLanguages(article);
  return { lang: requested && langs.includes(requested) ? requested : ORIGINAL_LANGUAGE, langs };
}

export function articleField(article: Article, field: 'title' | 'content' | 'author_name' | 'author_bio' | 'image_alt' | 'image_caption' | 'seo_description', lang: string) {
  const localized = lang !== ORIGINAL_LANGUAGE ? article.translations?.[lang]?.[field] : null;
  if (typeof localized === 'string' && localized.trim()) return localized;
  const base = article[field];
  return field === 'title' ? getDisplayText(base) : typeof base === 'string' ? base : '';
}

export function translationKind(article: Article, lang: string) {
  if (lang === ORIGINAL_LANGUAGE) return 'original';
  const version = article.translations?.[lang];
  return article.ai_translated_languages?.includes(lang) || version?.review_status === 'reviewed' || version?.review_status === 'machine' ? 'ai' : 'translated';
}

export const publicEmail = (value: unknown) => typeof value === 'string' && /^[a-z0-9.!+_-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value.trim()) ? value.trim() : undefined;
export const publicTelephone = (value: unknown) => typeof value === 'string' && /^\+?[0-9().\s-]{7,30}$/.test(value.trim()) && value.replace(/\D/g, '').length >= 7 ? value.trim() : undefined;

export function articleByline(article: Article, lang: string) {
  const name = articleField(article, 'author_name', lang).trim();
  const originalName = article.author_name?.trim() || '';
  const roleOnly = /^(?:editor(?:[ -]in[ -]chief)?|editorial (?:desk|team)|op[ -]ed contributor|편집국|편집부|편집장|편집인|기고자)$/i;
  const isDesk = !name || roleOnly.test(name) || roleOnly.test(originalName);
  return isDesk
    ? { name: `${SITE_NAME} Editorial Desk`, type: 'Organization' as const, url: `${SITE_URL}/about` }
    : { name, type: 'Person' as const, url: publicHttpsUrl(article.author_url) };
}

export function publicSourceUrls(values: unknown): string[] {
  return Array.isArray(values) ? [...new Set(values.flatMap((value) => publicHttpsUrl(value) || []))].slice(0, 12) : [];
}

// hashtags 컬럼은 '["a","b"]' (JSON 문자열) 또는 'a, b' 형태
export function parseHashtags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String).map((s) => s.trim()).filter(Boolean);
  } catch {
    /* JSON 이 아니면 쉼표 구분으로 처리 */
  }
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

// sitemap.xml 에 넣는 값 이스케이프 (Next.js 는 값을 그대로 출력하므로 직접 처리)
export function xmlSafe(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isVideoFile(url: string): boolean {
  return /\.(mp4|webm)(\?|$)/i.test(url);
}

export function youtubeThumb(id: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
}

// JSON-LD 를 <script> 에 안전하게 넣기 위한 직렬화 (</script> 주입 방지)
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

// 기사 본문에 HTML 문서 전체(<html><head><title>…)가 붙여넣어진 경우,
// <title>/<meta> 가 페이지 본문에 섞여 검색엔진이 제목을 잘못 읽지 않도록 정리합니다.
// (<head> 안의 <style> 은 디자인 유지를 위해 남김)
export function cleanEmbeddedHtml(html: string | null | undefined): string {
  let s = String(html ?? '');
  if (!/<(!doctype|html|head|body|title|meta)\b/i.test(s)) return s;
  s = s.replace(/<!doctype[^>]*>/gi, '');
  s = s.replace(/<head[^>]*>([\s\S]*?)<\/head>/gi, (_m, inner: string) =>
    (inner.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).join('\n')
  );
  s = s.replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '');
  s = s.replace(/<meta\b[^>]*>/gi, '');
  s = s.replace(/<\/?(html|body)\b[^>]*>/gi, '');
  return s.trim();
}




