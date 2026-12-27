// 뉴스 목록 / 카테고리 / 검색 — 서버 컴포넌트
//  /news                     전체 기사 (페이지 나눔: ?page=2 …)
//  /news?category=Economy    카테고리별
//  /news?search=키워드        검색 결과 (검색 결과 페이지는 noindex — 구글 권장)

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabase } from '@/utils/supabase';
import { HOME_CARD_COLUMNS } from '@/lib/headlines';
import { ARCHIVE_PATH, getArchiveSections } from '@/lib/news-archive';
import {
  SITE_NAME, SITE_URL, type Article,
  getDisplayText, articlePath, articleUrl, firstPublished, jsonLd,
} from '@/lib/seo';

const PAGE_SIZE = 30;
const LIST_COLUMNS_WITH_ALT = `${HOME_CARD_COLUMNS}, image_alt`;

function isMissingImageAlt(error: { code?: string; message?: string } | null) {
  return !!error && ['42703', 'PGRST204'].includes(error.code || '') && /\bimage_alt\b/i.test(error.message || '');
}

function newsQueryError(operation: string, error: { code?: string }) {
  const code = error.code && /^[A-Z0-9]+$/.test(error.code) ? error.code : 'NO_CODE';
  return new Error(`News query failed (${operation}) [${code}]`);
}

type NewsParams = { category?: string | string[]; search?: string | string[]; page?: string | string[] };
type SearchParams = Promise<NewsParams>;

function readParams(sp: NewsParams) {
  const category = typeof sp.category === 'string' && sp.category.trim() ? sp.category.trim() : null;
  const search = typeof sp.search === 'string' && sp.search.trim() ? sp.search.trim() : null;
  const page = sp.page === undefined ? 1 : typeof sp.page === 'string' && /^\d+$/.test(sp.page) ? Number(sp.page) : NaN;
  return { category, search, page };
}

function listHref(category: string | null, page: number) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return qs ? `/news?${qs}` : '/news';
}

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { category, search, page } = readParams(await searchParams);

  if (search) {
    return {
      title: `Search: ${search} | ${SITE_NAME}`,
      robots: { index: false, follow: true },
    };
  }

  const baseTitle = category ? `${category} News` : 'All News';
  const title = `${baseTitle}${page > 1 ? ` — Page ${page}` : ''} | ${SITE_NAME}`;
  const description = category
    ? `Latest ${category} news and analysis on South Korea's markets, policy and industry from ${SITE_NAME}.`
    : `Every story from ${SITE_NAME}: South Korea's markets, policy and industry intelligence for executives.`;

  return {
    title,
    description,
    alternates: { canonical: listHref(category, page) },
    openGraph: { title, description, url: SITE_URL + listHref(category, page), siteName: SITE_NAME, type: 'website' },
  };
}

async function getArticles(category: string | null, search: string | null, page: number) {
  if (search) {
    const { data, error } = await supabase.rpc('search_articles', { search_term: search });
    if (error) throw newsQueryError('search', error);
    // Preserve RPC relevance; read image and publication status from the source table.
    const ids = [...new Set((data || []).map((row: { id: string }) => row.id))] as string[];
    const byId = new Map<string, Article>();
    let columns = LIST_COLUMNS_WITH_ALT;
    for (let offset = 0; offset < ids.length; offset += 100) {
      const chunk = ids.slice(offset, offset + 100);
      const lookup = (selectColumns: string) => supabase.from('articles').select(selectColumns)
        .eq('is_published', true).in('id', chunk).overrideTypes<Article[], { merge: false }>();
      let result = await lookup(columns);
      if (columns === LIST_COLUMNS_WITH_ALT && isMissingImageAlt(result.error)) {
        columns = HOME_CARD_COLUMNS;
        result = await lookup(columns);
      }
      if (result.error) throw newsQueryError('search results', result.error);
      const matches = result.data;
      for (const match of matches || []) byId.set(match.id, match);
    }
    const rows = ids.flatMap((id) => byId.get(id) ?? []);
    return { articles: rows, total: rows.length };
  }

  // Check the count before sending a deep Range: PostgREST rejects invalid offsets.
  if (page > 1) {
    const query = supabase.from('articles').select('id', { head: true, count: 'exact' })
      .eq('is_published', true);
    if (category) query.eq('category', category);
    const { count, error } = await query;
    if (error) throw newsQueryError('count', error);
    if (page > Math.ceil((count ?? 0) / PAGE_SIZE)) notFound();
  }

  const loadArchive = (columns: string) => {
    const query = supabase.from('articles').select(columns, { count: 'exact' })
      .eq('is_published', true)
      .order('published_at', { ascending: false }).order('id', { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    return (category ? query.eq('category', category) : query).overrideTypes<Article[], { merge: false }>();
  };
  let result = await loadArchive(LIST_COLUMNS_WITH_ALT);
  if (isMissingImageAlt(result.error)) result = await loadArchive(HOME_CARD_COLUMNS);
  // The last page can disappear between the count and article queries.
  if (page > 1 && result.error?.code === 'PGRST103') notFound();
  if (result.error) throw newsQueryError('archive', result.error);
  const { data, count } = result;
  return { articles: data || [], total: count ?? 0 };
}

export default async function NewsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { category, search, page } = readParams(params);
  if (Array.isArray(params.category)) notFound();
  if (!Number.isSafeInteger(page) || page < 1 || (search && page > 1)) notFound();
  if (category && !(await getArchiveSections()).includes(category)) notFound();
  const { articles, total } = await getArticles(category, search, page);
  if (page > 1 && !articles.length) notFound();
  const totalPages = search ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE));

  const heading = search ? `Search Results for "${search}"` : category ? category : 'All News Archive';

  const structuredData = search
    ? null
    : [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: heading,
          url: SITE_URL + listHref(category, page),
          isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: articles.map((a, i) => ({
              '@type': 'ListItem',
              position: (page - 1) * PAGE_SIZE + i + 1,
              url: articleUrl(a),
              name: getDisplayText(a.title),
            })),
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
            { '@type': 'ListItem', position: 2, name: 'News', item: `${SITE_URL}/news` },
            ...(category
              ? [{ '@type': 'ListItem', position: 3, name: category, item: SITE_URL + listHref(category, 1) }]
              : []),
          ],
        },
      ];

  return (
    <div className="min-h-screen bg-[#fcfcfc] text-[#111111] font-sans">
      {structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />}

      <header className="max-w-5xl mx-auto px-4 py-8 border-b-2 border-black text-center">
        <Link href="/" className="text-gray-500 text-sm hover:text-black font-bold uppercase tracking-widest mb-4 inline-block">
          Back to Home
        </Link>
        <h1 className="text-4xl md:text-5xl font-black font-serif uppercase tracking-tighter">{heading}</h1>
        <Link href={ARCHIVE_PATH} className="mt-4 inline-block text-sm font-bold text-red-800 hover:underline">
          Browse by month and section
        </Link>
        {search && <p className="mt-4 text-gray-500 font-bold">Total {articles.length} articles found</p>}
      </header>

      <main className="max-w-5xl mx-auto px-4 py-10">
        {articles.length === 0 ? (
          <div className="text-center py-20 text-gray-500 font-serif italic text-xl">
            {search ? `"${search}"에 대한 검색 결과가 없습니다.` : '해당 조건에 등록된 기사가 없습니다.'}
          </div>
        ) : (
          <div className="flex flex-col gap-10">
            {articles.map((article) => {
              const title = getDisplayText(article.title);
              return (
                <Link key={article.id} href={articlePath(article)}>
                  <article className={`flex group cursor-pointer border-b border-gray-200 ${search ? 'flex-row-reverse items-start gap-4 pb-6 sm:gap-6' : 'flex-col gap-6 pb-10 md:flex-row'}`}>
                    {article.image_url && (
                      <div className={`shrink-0 overflow-hidden bg-gray-200 ${search ? 'aspect-[4/3] w-24 rounded-md sm:w-40' : 'h-48 w-full md:w-1/3'}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={article.image_url} alt={article.image_alt || ''} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 grayscale-[20%]" />
                      </div>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col justify-center break-words">
                      <span className="text-red-800 font-bold text-xs tracking-widest uppercase mb-2">{article.category}</span>
                      <h2 className="text-2xl md:text-3xl font-bold font-serif leading-snug group-hover:text-red-800 transition-colors mb-3">{title}</h2>
                      <div className="text-xs font-bold text-gray-400 mt-4 uppercase">
                        <time dateTime={firstPublished(article)}>
                          {new Date(firstPublished(article)).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Seoul' })}
                        </time>
                        {' '}| By {article.author_name || 'Editor-in-Chief'}
                      </div>
                    </div>
                  </article>
                </Link>
              );
            })}
          </div>
        )}

        {/* 페이지 이동 — 일반 <a> 링크라 크롤러가 오래된 기사까지 따라갈 수 있음 */}
        {totalPages > 1 && (
          <nav aria-label="Pagination" className="flex justify-between items-center mt-12 text-sm font-bold uppercase tracking-widest">
            {page > 1 ? (
              <Link href={listHref(category, page - 1)} className="text-gray-600 hover:text-black">← Newer</Link>
            ) : <span />}
            <span className="text-gray-400">Page {page} / {totalPages}</span>
            {page < totalPages ? (
              <Link href={listHref(category, page + 1)} className="text-gray-600 hover:text-black">Older →</Link>
            ) : <span />}
          </nav>
        )}
      </main>
    </div>
  );
}
