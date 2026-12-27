// 기사 상세 — /article/15/영문-제목  (서버 컴포넌트)
//  - /article/15, /article/15/틀린-제목, 예전 /article/UUID 주소는 모두 정식 주소로 영구 이동(308)합니다.
//  - 같은 코드를 app/article/[id]/[slug]/page.tsx 에서도 그대로 사용합니다.
//  - 기사 본문·제목·작성자·배너를 서버에서 완성된 HTML로 보냅니다.
//  - NewsArticle / BreadcrumbList 구조화 데이터(JSON-LD)로 구글 뉴스·검색 결과에 기사 정보가 표시되게 합니다.
//  - DB에 저장된 번역본이 있는 언어만 ?lang=xx 주소로 hreflang 연결합니다.

import type { Metadata } from 'next';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { cache } from 'react';
import { supabase } from '@/utils/supabase';
import ArticleClient from '../ArticleClient';
import Link from 'next/link';
import { listVideos, watchPath } from '@/lib/editorial-videos';
import { absoluteArticleImage, firstBodyImage, normalizeArticleBody } from '@/lib/article-body';
import {
  SITE_URL, SITE_NAME, LOGO_URL, DEFAULT_OG_IMAGE, UUID_RE, ARTICLE_REF_COLUMNS,
  type Article,
  getDisplayText, stripHtml, articlePath, articleUrl, resolveArticleLanguage, parseHashtags, firstPublished, articleModified, jsonLd, articleField, articleByline, publicSourceUrls,
} from '@/lib/seo';

type Params = Promise<{ id: string; slug?: string }>;
type SearchParams = Promise<{ lang?: string | string[] }>;

const PUBLIC_ARTICLE_COLUMNS = [ARTICLE_REF_COLUMNS, 'content, category, image_url, image_alt, image_caption, seo_description',
  'author_name, author_bio, author_url, author_image_url, author_department, author_email, author_phone',
  'created_at, published_at, updated_at, hashtags, translations, ai_translated_languages, source_urls, allow_comments',
  ...['profile_banner', 'subscribe_banner'].flatMap((prefix) => ['url', 'link', 'alt', 'visible', 'has_text', 'text', 'text_x', 'text_y', 'text_w', 'text_h'].map((suffix) => `${prefix}_${suffix}`)),
].join(', ');

// generateMetadata 와 페이지 본문이 같은 요청에서 DB를 두 번 조회하지 않도록 캐시
// id 자리에는 기사 번호(15) 또는 예전 UUID 가 올 수 있습니다.
const getArticle = cache(async (id: string): Promise<Article | null> => {
  const isNumber = /^[1-9][0-9]{0,9}$/.test(id);
  if (!isNumber && !UUID_RE.test(id)) return null;
  const { data, error } = await supabase
    .from('articles')
    .select(PUBLIC_ARTICLE_COLUMNS)
    .eq(isNumber ? 'article_no' : 'id', id)
    .eq('is_published', true)
    .maybeSingle();
  if (error) throw new Error('Public article query failed');
  if (!data) return null;
  const article = data as unknown as Article;
  article.content = normalizeArticleBody(article.content);
  article.image_url = absoluteArticleImage(article.image_url, SITE_URL) || null;
  if (article.translations) {
    for (const t of Object.values(article.translations)) {
      if (t && typeof t.content === 'string') t.content = normalizeArticleBody(t.content);
    }
  }
  return article;
});

const localized = articleField;

function articleDescription(article: Article, lang: string, size = 160) {
  const translationDescription = lang !== 'en' ? article.translations?.[lang]?.seo_description : article.seo_description;
  if (typeof translationDescription === 'string' && translationDescription.trim()) return stripHtml(translationDescription, size);
  const content = localized(article, 'content', lang);
  const paragraphs = [...content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => stripHtml(match[1], size)).filter(Boolean);
  const first = paragraphs.find((paragraph) => paragraph !== localized(article, 'title', lang));
  return first || stripHtml(content, size) || localized(article, 'title', lang);
}

const resolveLang = (article: Article, requested?: string | string[]) => resolveArticleLanguage(article, typeof requested === 'string' ? requested : undefined);

function preferredImage(article: Article, lang: string) {
  return article.image_url || firstBodyImage(localized(article, 'content', lang), articleUrl(article).split('?')[0]);
}

export async function generateMetadata(
  { params, searchParams }: { params: Params; searchParams: SearchParams }
): Promise<Metadata> {
  const { id } = await params;
  const { lang: requested } = await searchParams;
  const article = await getArticle(id);
  if (!article) return { title: `${SITE_NAME}`, robots: { index: false, follow: true } };

  const { lang, langs } = resolveLang(article, requested);
  const title = localized(article, 'title', lang);
  const description = articleDescription(article, lang);
  const image = preferredImage(article, lang) || DEFAULT_OG_IMAGE;
  const keywords = parseHashtags(lang !== 'en' ? article.translations?.[lang]?.hashtags ?? article.hashtags : article.hashtags);
  const byline = articleByline(article, lang);

  // 번역본이 저장된 언어끼리 서로 연결 (hreflang)
  const languages: Record<string, string> = {};
  for (const code of langs) languages[code] = articlePath(article, code);
  languages['x-default'] = articlePath(article);

  return {
    title: `${title} | ${SITE_NAME}`,
    description,
    authors: [{ name: byline.name, url: byline.url }],
    category: article.category,
    alternates: {
      canonical: articlePath(article, lang),
      languages: langs.length > 1 ? languages : undefined,
    },
    openGraph: {
      type: 'article',
      url: articleUrl(article, lang),
      siteName: SITE_NAME,
      title,
      description,
      locale: ({ en: 'en_US', ko: 'ko_KR', ja: 'ja_JP', 'zh-CN': 'zh_CN', ru: 'ru_RU', mn: 'mn_MN', vi: 'vi_VN' } as Record<string, string>)[lang],
      publishedTime: firstPublished(article),
      modifiedTime: articleModified(article),
      section: article.category,
      authors: byline.url ? [byline.url] : undefined,
      tags: keywords,
      images: [{ url: image, alt: localized(article, 'image_alt', lang) || title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
    robots: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  };
}

export default async function ArticlePage(
  { params, searchParams }: { params: Params; searchParams: SearchParams }
) {
  const { id } = await params;
  const { lang: requested } = await searchParams;
  const article = await getArticle(id);
  if (!article) notFound();

  const { lang } = resolveLang(article, requested);
  // 등록되지 않은 번역은 추후 발행될 수 있어 일시 이동으로 처리합니다.
  const canonicalPath = articlePath(article, lang);
  const [canonicalPathname] = canonicalPath.split('?');
  const { slug } = await params;
  const currentPathname = `/article/${id}${slug ? `/${slug}` : ''}`;
  if (requested !== undefined && requested !== 'en' && requested !== lang) redirect(canonicalPath);
  if (currentPathname !== canonicalPathname || requested === 'en') {
    permanentRedirect(canonicalPath);
  }

  const title = localized(article, 'title', lang);
  const byline = articleByline(article, lang);
  const image = preferredImage(article, lang);
  const sources = publicSourceUrls(article.source_urls);
  const keywords = parseHashtags(lang !== 'en' ? article.translations?.[lang]?.hashtags ?? article.hashtags : article.hashtags);
  const originalUrl = articleUrl(article);
  const translationSource = article.translations?.[lang]?.source_lang;
  const related = await supabase.from('articles').select(ARTICLE_REF_COLUMNS)
    .eq('is_published', true).eq('category', article.category).neq('id', article.id)
    .order('published_at', { ascending: false }).order('id', { ascending: false }).limit(4);
  const relatedVideos = listVideos().filter((video) => video.relatedArticlePath === articlePath(article));

  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      '@id': `${articleUrl(article, lang)}#article`,
      mainEntityOfPage: {
        '@type': 'WebPage', '@id': articleUrl(article, lang),
        ...(image ? { primaryImageOfPage: { '@type': 'ImageObject', url: image } } : {}),
      },
      headline: title,
      description: articleDescription(article, lang, 300),
      ...(image ? { image: [image] } : {}),
      datePublished: firstPublished(article),
      dateModified: articleModified(article),
      inLanguage: lang,
      articleSection: article.category,
      keywords: keywords.join(', ') || undefined,
      ...(lang !== 'en' && (!translationSource || translationSource === 'en') ? { translationOfWork: { '@type': 'NewsArticle', '@id': `${originalUrl}#article`, url: originalUrl, inLanguage: 'en' } } : {}),
      ...(sources.length ? { citation: sources } : {}),
      isAccessibleForFree: true,
      author: [{
        '@type': byline.type,
        name: byline.name,
        ...(byline.url ? { url: byline.url } : {}),
        ...(byline.type === 'Person' && article.author_image_url ? { image: article.author_image_url } : {}),
      }],
      publisher: {
        '@type': 'NewsMediaOrganization',
        '@id': `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: { '@type': 'ImageObject', url: LOGO_URL },
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: article.category, item: `${SITE_URL}/news?category=${encodeURIComponent(article.category)}` },
        { '@type': 'ListItem', position: 3, name: title, item: articleUrl(article, lang) },
      ],
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />
      <ArticleClient key={lang} initialArticle={article} articleId={article.id} initialLang={lang} />
      <nav aria-label="Related coverage" className="mx-auto w-full max-w-3xl border-t border-gray-200 px-4 py-8">
        <h2 className="font-serif text-2xl font-bold">More in {article.category}</h2>
        <ul className="my-4 space-y-3">
          {(related.data || []).map((story) => <li key={story.id}><Link href={articlePath(story)} className="font-semibold underline">{getDisplayText(story.title)}</Link></li>)}
          {relatedVideos.map((video) => <li key={video.slug}><Link href={watchPath(video)} className="font-semibold underline">Watch: {video.title}</Link></li>)}
        </ul>
        <div className="flex flex-wrap gap-4 text-sm font-bold underline"><Link href={`/news?category=${encodeURIComponent(article.category)}`}>{article.category} news</Link><Link href="/news/archive">Monthly archive</Link><Link href="/about">About this publication</Link></div>
      </nav>
    </>
  );
}



