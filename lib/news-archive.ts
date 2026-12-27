import { cache } from 'react';
import { ARTICLE_REF_COLUMNS, firstPublished, type Article } from '@/lib/seo';
import { supabase } from '@/utils/supabase';

export const ARCHIVE_PATH = '/news/archive';
const BATCH_SIZE = 500;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

type ArchiveDate = Pick<Article, 'category' | 'published_at' | 'created_at'>;
export type ArchiveArticle = ArchiveDate & Pick<Article, 'id' | 'article_no' | 'title' | 'source_language' | 'url_slug'>;

export function archiveMonth(date: string): string | null {
  const time = Date.parse(date);
  return Number.isFinite(time) ? new Date(time + KST_OFFSET_MS).toISOString().slice(0, 7) : null;
}

export function monthBounds(month: string): { start: string; end: string } | null {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, number] = month.split('-').map(Number);
  // UTC timestamps bracketing [first day 00:00 KST, next month 00:00 KST).
  return {
    start: new Date(Date.UTC(year, number - 1, 1, -9)).toISOString(),
    end: new Date(Date.UTC(year, number, 1, -9)).toISOString(),
  };
}

export function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

// Keep ordinary names readable and encode the rest in an ASCII-only namespace.
// A catch-all ISR request can represent %-encoded route params differently in
// metadata and in the page itself, so archive path segments must not contain %.
function sectionSegment(section: string) {
  return /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(section) ? section : `~${Buffer.from(section).toString('base64url')}`;
}

export function archiveSection(segment: string): string | null {
  const name = segment.startsWith('~') ? Buffer.from(segment.slice(1), 'base64url').toString('utf8') : segment;
  return name && sectionSegment(name) === segment ? name : null;
}

export function sectionArchivePath(section: string) {
  return `${ARCHIVE_PATH}/section/${sectionSegment(section)}`;
}

export function monthArchivePath(month: string, section?: string) {
  return `${ARCHIVE_PATH}/${month}${section ? `/${sectionSegment(section)}` : ''}`;
}

function archiveQueryError(operation: string, error: { code?: string }) {
  const code = error.code && /^[A-Z0-9]+$/.test(error.code) ? error.code : 'NO_CODE';
  return new Error(`News archive query failed (${operation}) [${code}]`);
}

export const getArchiveSections = cache(async () => {
  const { data, error } = await supabase.from('categories').select('name').order('sort_order');
  if (error) throw archiveQueryError('sections', error);
  return [...new Set((data ?? []).map(({ name }) => name as string).filter(Boolean))];
});

export const getArchiveIndex = cache(async () => {
  const sections = await getArchiveSections();
  const knownSections = new Set(sections);
  const months = new Map<string, Set<string>>();

  for (let from = 0;; from += BATCH_SIZE) {
    const { data, error } = await supabase.from('articles').select('category, published_at, created_at')
      .eq('is_published', true).order('published_at', { ascending: false }).order('id', { ascending: false })
      .range(from, from + BATCH_SIZE - 1).overrideTypes<ArchiveDate[], { merge: false }>();
    if (error) throw archiveQueryError('index', error);

    for (const article of data ?? []) {
      const month = archiveMonth(firstPublished(article));
      if (!month || !monthBounds(month)) continue;
      const monthSections = months.get(month) ?? new Set<string>();
      if (knownSections.has(article.category)) monthSections.add(article.category);
      months.set(month, monthSections);
    }
    if (!data || data.length < BATCH_SIZE) break;
  }

  return [...months.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([month, names]) => ({
    month, sections: sections.filter((name) => names.has(name)),
  }));
});

export const getArchiveArticles = cache(async (month: string, section?: string) => {
  const bounds = monthBounds(month);
  if (!bounds) return [];
  const { start, end } = bounds;
  const articles: ArchiveArticle[] = [];

  for (let from = 0;; from += BATCH_SIZE) {
    const query = supabase.from('articles')
      .select(`${ARTICLE_REF_COLUMNS}, category, published_at, created_at`)
      .eq('is_published', true)
      // Keep membership consistent with firstPublished() for legacy rows.
      .or(`and(published_at.gte.${start},published_at.lt.${end}),and(published_at.is.null,created_at.gte.${start},created_at.lt.${end})`)
      .order('published_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false })
      .range(from, from + BATCH_SIZE - 1);
    if (section) query.eq('category', section);
    const { data, error } = await query.overrideTypes<ArchiveArticle[], { merge: false }>();
    if (error) throw archiveQueryError('articles', error);
    articles.push(...(data ?? []));
    if (!data || data.length < BATCH_SIZE) break;
  }

  return articles.sort((a, b) => Date.parse(firstPublished(b)) - Date.parse(firstPublished(a)));
});
