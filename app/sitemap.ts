import type { MetadataRoute } from 'next';
import { supabase } from '@/utils/supabase';
import {
  absoluteArticleImage,
  bodyImageUrls,
  normalizeArticleBody,
} from '@/lib/article-body';
import {
  articleModified,
  ARTICLE_REF_COLUMNS,
  articleUrl,
  originalLanguage,
  isVideoFile,
  SITE_URL,
  storedLanguages,
  type Article,
  xmlSafe,
} from '@/lib/seo';
import { listVideos, watchPath } from '@/lib/editorial-videos';
import { ARCHIVE_PATH, getArchiveIndex, monthArchivePath, sectionArchivePath } from '@/lib/news-archive';

export const revalidate = 3600;

function sitemapQueryError(
  table: 'articles',
  error: { code?: string; message?: string }
): Error {
  const code = error.code?.trim().toUpperCase();

  // 원본 메시지 대신 오류 코드와 진단 단서만 로그에 남깁니다.
  if (!code || !/^[A-Z0-9]+$/.test(code)) {
    const hint = /fetch failed|failed to fetch/i.test(error.message ?? '')
      ? '요청 자체가 실패했습니다. Preview의 Supabase 연결을 확인하세요.'
      : 'Supabase 오류 코드가 없습니다. Preview 연결 설정과 응답을 확인하세요.';

    return new Error(`Sitemap query failed (${table}) [NO_CODE]: ${hint}`);
  }

  const hints: Record<string, string> = {
    '42P01': '테이블이 없습니다. 연결된 Supabase 프로젝트를 확인하세요.',
    '42703': '조회에 필요한 열이 없습니다. SEO 마이그레이션 적용 여부를 확인하세요.',
    '42501': '읽기 권한이 없습니다. 공개 기사에 대한 익명 조회 권한을 확인하세요.',
    PGRST204: 'API 스키마 캐시에 필요한 열이 없습니다. 실제 스키마와 마이그레이션을 확인하세요.',
    PGRST205: 'API에서 테이블을 찾을 수 없습니다. 연결된 프로젝트와 공개 스키마를 확인하세요.',
    PGRST301: '인증 토큰이 유효하지 않습니다. Preview의 공개 키와 프로젝트 주소를 확인하세요.',
  };

  return new Error(
    `Sitemap query failed (${table}) [${code}]: ${
      hints[code] ?? '이 오류 코드를 기준으로 Supabase API 로그를 확인하세요.'
    }`
  );
}

async function getPublishedArticles(): Promise<Article[]> {
  const articles: Article[] = [];
  const batchSize = 200;
  const maxArticles = 6500;

  for (let from = 0; from < maxArticles; from += batchSize) {
    const to = Math.min(from + batchSize, maxArticles) - 1;
    const { data, error } = await supabase
      .from('articles')
      .select(
        `${ARTICLE_REF_COLUMNS}, created_at, published_at, updated_at, image_url, content, translations`
      )
      .eq('is_published', true)
      .order('published_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);

    if (error) throw sitemapQueryError('articles', error);
    if (!data?.length) break;

    articles.push(...(data as unknown as Article[]));
    if (data.length < to - from + 1) break;
  }

  return articles;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [articles, archive] = await Promise.all([
    getPublishedArticles(),
    getArchiveIndex(),
  ]);

  const videos = listVideos();
  const archivePaths = new Set<string>();
  const populatedSections = new Set<string>();
  if (archive.length) archivePaths.add(ARCHIVE_PATH);
  for (const { month, sections } of archive) {
    archivePaths.add(monthArchivePath(month));
    for (const section of sections) {
      populatedSections.add(section);
      archivePaths.add(sectionArchivePath(section));
      archivePaths.add(monthArchivePath(month, section));
    }
  }
  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/` },
    { url: `${SITE_URL}/news` },
    ...[...archivePaths].map((path) => ({ url: SITE_URL + path })),
    { url: `${SITE_URL}/about` },
    { url: `${SITE_URL}/site-information` },
    { url: `${SITE_URL}/subscribe` },
    ...(videos.length ? [{ url: `${SITE_URL}/videos` }] : []),
    ...videos.map((video) => ({
      url: SITE_URL + watchPath(video),
      lastModified: video.uploadDate,
    })),
    ...[...populatedSections].map((category) => ({
      url: `${SITE_URL}/news?${new URLSearchParams({ category })}`,
    })),
  ];

  for (const article of articles) {
    const leadImage = absoluteArticleImage(article.image_url, SITE_URL);

    for (const lang of storedLanguages(article)) {
      const url = articleUrl(article, lang);
      const content =
        lang === originalLanguage(article) ? article.content : article.translations?.[lang]?.content;
      const html = normalizeArticleBody(typeof content === 'string' ? content : '');
      const images = [...new Set([leadImage, ...bodyImageUrls(html, url, 12)])]
        .filter((src): src is string => Boolean(src) && !isVideoFile(src!));

      entries.push({
        url: xmlSafe(url),
        lastModified: articleModified(article),
        ...(images.length ? { images: images.map(xmlSafe) } : {}),
      });
    }
  }

  return entries;
}
