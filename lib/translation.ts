// 기사 번역 공용 코드 (관리자 화면과 번역 API가 함께 사용)
import { normalizeArticleBody } from '@/lib/article-body';

export const TRANSLATION_LANGUAGES = {
  en: { label: '영어', name: 'English' },
  ko: { label: '한국어', name: 'Korean' },
  ja: { label: '일본어', name: 'Japanese' },
  'zh-CN': { label: '중국어(간체)', name: 'Simplified Chinese (mainland China)' },
  ru: { label: '러시아어', name: 'Russian' },
  mn: { label: '몽골어', name: 'Mongolian (Khalkha, Cyrillic script)' },
  vi: { label: '베트남어', name: 'Vietnamese' },
} as const;
export type LangCode = keyof typeof TRANSLATION_LANGUAGES;
export const isLangCode = (value: unknown): value is LangCode => typeof value === 'string' && Object.hasOwn(TRANSLATION_LANGUAGES, value);

export type ArticleDoc = {
  title: string; content: string; hashtags: string[]; author_name: string; author_bio: string;
  seo_description: string; image_alt: string; image_caption: string;
};
export type Segment = { id: string; text: string };
export type SegmentNote = { id: string; note: string };

/** translations[언어] 안에 함께 저장하는 검수 정보. notes 는 검수 전 초안에만 저장합니다. */
export type TranslationMeta = {
  review_status: 'machine' | 'reviewed';
  source_lang: LangCode; source_hash: string; translated_at: string; notes?: string[];
};

export function readTranslationMeta(entry: unknown): TranslationMeta | undefined {
  if (!entry || typeof entry !== 'object') return undefined;
  const value = entry as Record<string, unknown>;
  if ((value.review_status !== 'machine' && value.review_status !== 'reviewed') || !isLangCode(value.source_lang)) return undefined;
  return {
    review_status: value.review_status, source_lang: value.source_lang,
    source_hash: String(value.source_hash || ''), translated_at: String(value.translated_at || ''),
    ...(Array.isArray(value.notes) ? { notes: value.notes.map(String) } : {}),
  };
}

export const unreviewedLanguages = (translations: unknown): LangCode[] =>
  Object.entries((translations || {}) as Record<string, unknown>)
    .filter(([lang, entry]) => isLangCode(lang) && readTranslationMeta(entry)?.review_status === 'machine').map(([lang]) => lang as LangCode);

const FIELDS = {
  title: '제목', author_name: '작성자 이름', author_bio: '작성자 소개',
  seo_description: '기사 요약', image_alt: '대표 사진 대체 텍스트', image_caption: '대표 사진 캡션',
} as const;
const fieldNames = Object.keys(FIELDS) as (keyof typeof FIELDS)[];

const INLINE = new Set(['a', 'b', 'strong', 'em', 'i', 'u', 's', 'sup', 'sub', 'mark', 'span', 'br', 'code']);
const decode = (text: string) => text.replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const encode = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TOKEN = /⟦\/?\d+\/?⟧/g;

type BodyPart = string | { id: string; before: string; after: string; tags: Record<string, string> };

/** 본문을 문단 단위로 나눕니다. 사진·표·상자의 구조는 밖에 두고 글자만 번역하므로 서식이 깨지지 않습니다. */
function splitBody(html: string) {
  const parts: BodyPart[] = [];
  const segments: Segment[] = [];
  let run: { tag?: string; name?: string; raw: string }[] = [];
  const add = (raw: string, tags: Record<string, string> = {}) => {
    const before = raw.match(/^\s*/)![0]; const after = raw.slice(before.length).match(/\s*$/)![0];
    const id = `body:${segments.length}`;
    segments.push({ id, text: raw.trim() }); parts.push({ id, before, after, tags });
  };
  const flush = () => {
    const raw = run.map((item) => item.raw).join('');
    if (/\p{L}/u.test(run.filter((item) => !item.tag).map((item) => decode(item.raw)).join(''))) {
      const tags: Record<string, string> = {}; const open: { name: string; n: number }[] = []; let count = 0;
      add(run.map((item) => {
        if (!item.tag) return decode(item.raw);
        let token: string;
        if (item.raw.startsWith('</')) {
          const index = open.findLastIndex((entry) => entry.name === item.name);
          token = index < 0 ? `⟦${++count}/⟧` : `⟦/${open.splice(index, 1)[0].n}⟧`;
        } else if (item.name === 'br') token = `⟦${++count}/⟧`;
        else { open.push({ name: item.name!, n: ++count }); token = `⟦${count}⟧`; }
        tags[token] = item.raw; return token;
      }).join(''), tags);
    } else if (raw) parts.push(raw);
    run = [];
  };
  for (const raw of html.split(/(<[^>]+>)/).filter(Boolean)) {
    const name = raw.match(/^<\/?([a-z][a-z0-9]*)/i)?.[1].toLowerCase();
    if (!name) run.push({ raw });
    else if (INLINE.has(name)) run.push({ tag: raw, name, raw });
    else {
      flush();
      const alt = name === 'img' && raw.match(/^([\s\S]*?\salt=")([^"]*)("[\s\S]*)$/);
      if (alt && /\p{L}/u.test(alt[2])) { parts.push(alt[1]); add(decode(alt[2])); parts.push(alt[3]); } else parts.push(raw);
    }
  }
  flush();
  return { parts, segments };
}

export function docToSegments(doc: ArticleDoc): Segment[] {
  return [
    ...fieldNames.filter((name) => doc[name].trim()).map((name) => ({ id: name, text: doc[name].trim() })),
    ...doc.hashtags.map((text, index) => ({ id: `tag:${index}`, text })),
    ...splitBody(normalizeArticleBody(doc.content)).segments,
  ];
}

export function segmentsToDoc(source: ArticleDoc, translated: Segment[]): ArticleDoc {
  const texts = new Map(translated.map((segment) => [segment.id, segment.text]));
  const { parts } = splitBody(normalizeArticleBody(source.content));
  const html = parts.map((part) => typeof part === 'string' ? part
    : part.before + encode((texts.get(part.id) || '').trim()).replace(TOKEN, (token) => part.tags[token] ?? '') + part.after).join('');
  return {
    ...(Object.fromEntries(fieldNames.map((name) => [name, texts.get(name)?.trim() || ''])) as Pick<ArticleDoc, keyof typeof FIELDS>),
    hashtags: [...new Set(source.hashtags.map((_, index) => (texts.get(`tag:${index}`) || '').replace(/^#/, '').trim()).filter(Boolean))],
    content: normalizeArticleBody(html),
  };
}

/** 문단이 빠졌거나 서식 표시가 달라진 번역을 찾아냅니다. */
export function invalidSegments(source: Segment[], translated: Segment[]): string[] {
  const texts = new Map(translated.map((segment) => [segment.id, segment.text]));
  return source.filter(({ id, text }) => {
    const result = texts.get(id);
    if (!result?.trim()) return true;
    const found = result.match(TOKEN) || [];
    if ([...found].sort().join() !== (text.match(TOKEN) || []).sort().join()) return true;
    return found.some((token) => token.startsWith('⟦/') && result.indexOf(token) < result.indexOf(token.replace('/', '')));
  }).map(({ id }) => id);
}

// 단위가 바뀌는 숫자(6천억 → 600 billion, 12월 → December)는 비교에서 제외합니다.
const NUMBER = /\d[\d.,]*(?!\d)(?!\s*(?:월|月|[만억조천백십万億亿兆千百]|тэрбум|сая|тр\b|млрд|млн|тыс|tỷ|triệu|nghìn|billion|million|trillion|thousand))/giu;
const digits = (text: string) => text.replace(/[.,\s\u00a0\u202f]/g, '');

/** 원문에 있는 숫자가 번역문에 보이지 않으면 검수 메모로 알립니다. */
export function numberNotes(source: Segment[], translated: Segment[]): SegmentNote[] {
  const texts = new Map(translated.map((segment) => [segment.id, segment.text]));
  return source.flatMap(({ id, text }) => {
    const target = digits((texts.get(id) || '').replace(TOKEN, ' '));
    const missing = [...new Set((text.replace(TOKEN, ' ').match(NUMBER) || []).map((value) => value.replace(/[.,]+$/, '')))]
      .filter((value) => digits(value).length > 1 && !target.includes(digits(value)));
    return missing.length ? [{ id, note: `원문의 숫자 ${missing.join(', ')}이(가) 번역문에 같은 형태로 보이지 않습니다.` }] : [];
  });
}

export function describeNote({ id, note }: SegmentNote, source: Segment[]): string {
  if (id in FIELDS) return `${FIELDS[id as keyof typeof FIELDS]}: ${note}`;
  if (id.startsWith('tag:')) return `해시태그: ${note}`;
  const text = source.find((segment) => segment.id === id)?.text.replace(TOKEN, '').trim();
  return text ? `“${text.slice(0, 28)}${text.length > 28 ? '…' : ''}”: ${note}` : note;
}

export function sourceHash(doc: ArticleDoc): string {
  const text = JSON.stringify(docToSegments(doc));
  let hash = 5381;
  for (let index = 0; index < text.length; index++) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return `${hash.toString(36)}-${text.length}`;
}

export function detectLanguage(text: string): LangCode | undefined {
  const plain = text.replace(/<[^>]*>/g, ' ');
  const count = (pattern: RegExp) => (plain.match(pattern) || []).length;
  const total = count(/\p{L}/gu);
  if (total < 20) return undefined;
  if (count(/\p{Script=Hangul}/gu) / total > 0.3) return 'ko';
  if (count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) / total > 0.15) return 'ja';
  if (count(/\p{Script=Han}/gu) / total > 0.3) return 'zh-CN';
  if (count(/\p{Script=Cyrillic}/gu) / total > 0.5) return count(/[өүӨҮ]/g) / total > 0.01 ? 'mn' : 'ru';
  if (count(/[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi) / total > 0.03) return 'vi';
  return count(/\p{Script=Latin}/gu) / total > 0.8 ? 'en' : undefined;
}
