// Google News 사이트맵 — 최근 48시간 안에 발행된 기사 (구글 뉴스 규격)
// https://www.ceodailybrief.com/news-sitemap.xml

import { supabase } from '@/utils/supabase';
import { ARTICLE_REF_COLUMNS, SITE_NAME, articleUrl, getDisplayText, originalLanguage, xmlSafe } from '@/lib/seo';

// 빌드 시점의 빈 XML을 재사용하지 않고 요청마다 현재 발행 상태를 조회합니다.
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const now = Date.now();
  const since = new Date(now - 48 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('articles')
    .select(`${ARTICLE_REF_COLUMNS}, published_at`)
    .eq('is_published', true)
    .gte('published_at', since)
    .lte('published_at', new Date(now).toISOString())
    .order('published_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1000);
  if (error) return new Response('News sitemap temporarily unavailable', { status: 503, headers: NO_STORE });

  const items = (data || [])
    .map((a) => `  <url>
    <loc>${xmlSafe(articleUrl(a))}</loc>
    <news:news>
      <news:publication>
        <news:name>${xmlSafe(SITE_NAME)}</news:name>
        <news:language>${originalLanguage(a)}</news:language>
      </news:publication>
      <news:publication_date>${new Date(a.published_at).toISOString()}</news:publication_date>
      <news:title>${xmlSafe(getDisplayText(a.title))}</news:title>
    </news:news>
  </url>`)
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${items}
</urlset>`;

  return new Response(xml, {
    headers: {
      ...NO_STORE,
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
}
