'use server';

import { supabase } from '@/utils/supabase';
import { UUID_RE, type Article } from '@/lib/seo';
import { HEADLINE_SLOTS, HOME_CARD_COLUMNS, type StoryCursor } from '@/lib/headlines';

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export async function loadMoreStories(cursor: StoryCursor | null, skipIds: string[], count: number) {
  if (!Number.isInteger(count) || count < 0 || count > 6 || !Array.isArray(skipIds) ||
      skipIds.length > HEADLINE_SLOTS.length || skipIds.some((id) => typeof id !== 'string' || !UUID_RE.test(id)) ||
      (cursor && (typeof cursor.id !== 'string' || !UUID_RE.test(cursor.id) ||
        typeof cursor.publishedAt !== 'string' || !ISO_TIMESTAMP.test(cursor.publishedAt) || !Number.isFinite(Date.parse(cursor.publishedAt))))) {
    throw new Error('Invalid story page');
  }

  let query = supabase.from('articles').select(HOME_CARD_COLUMNS).eq('is_published', true)
    .order('published_at', { ascending: false }).order('id', { ascending: false }).limit(count + 1);
  if (skipIds.length) query = query.not('id', 'in', `(${skipIds.join(',')})`);
  if (cursor) {
    const date = `"${cursor.publishedAt}"`;
    query = query.or(`published_at.lt.${date},and(published_at.eq.${date},id.lt.${cursor.id})`);
  }
  const { data, error } = await query;
  if (error) throw new Error('Unable to load published stories');
  const rows = (data || []) as Article[];
  return { stories: rows.slice(0, count), hasMore: rows.length > count };
}
