import type { MetadataRoute } from 'next';
import { supabase } from '@/utils/supabase';
import { absoluteArticleImage, bodyImageUrls, normalizeArticleBody } from '@/lib/article-body';
import { articleUrl, articleModified, isVideoFile, SITE_URL, storedLanguages, type Article, xmlSafe } from '@/lib/seo';
import { listVideos, watchPath } from '@/lib/editorial-videos';

export const revalidate = 3600;

async function getPublishedArticles() {
  const articles: Article[] = [];
  const batchSize = 200;
  for (let from = 0; ; from += batchSize) {
    const { data, error } = await supabase.from('articles')
      .select('id, article_no, title, created_at, published_at, updated_at, image_url, content, translations')
      .eq('is_published', true).order('published_at', { ascending: false }).order('id', { ascending: false })
      .range(from, from + batchSize - 1);
    if (error) throw new Error('Unable to read articles for sitemap');
    articles.push(...(data || []) as unknown as Article[]);
    if (!data || data.length < batchSize || articles.length >= 6500) break;
  }
  return articles.slice(0, 6500);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [articles, categories] = await Promise.all([
    getPublishedArticles(), supabase.from('categories').select('name').order('sort_order', { ascending: true }),
  ]);
  if (categories.error) throw new Error('Unable to read category sitemap entries');
  const videos = listVideos();
  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/` }, { url: `${SITE_URL}/news` }, { url: `${SITE_URL}/about` }, { url: `${SITE_URL}/subscribe` },
    ...(videos.length ? [{ url: `${SITE_URL}/videos` }] : []),
    ...videos.map((video) => ({ url: SITE_URL + watchPath(video), lastModified: video.uploadDate })),
    ...(categories.data || []).map((category) => ({ url: `${SITE_URL}/news?category=${encodeURIComponent(category.name)}` })),
  ];
  for (const article of articles) {
    const lead = absoluteArticleImage(article.image_url, SITE_URL);
    for (const lang of storedLanguages(article)) {
      const url = articleUrl(article, lang);
      const content = lang === 'en' ? article.content : article.translations?.[lang]?.content;
      const images = [...new Set([lead, ...bodyImageUrls(normalizeArticleBody(typeof content === 'string' ? content : ''), url, 12)])]
        .filter((src): src is string => !!src && !isVideoFile(src));
      entries.push({ url: xmlSafe(url), lastModified: articleModified(article), ...(images.length ? { images: images.map(xmlSafe) } : {}) });
    }
  }
  return entries;
}
