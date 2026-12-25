// 기사 상세 — /article/15/영문-제목  (서버 컴포넌트)
//  - /article/15, /article/15/틀린-제목, 예전 /article/UUID 주소는 모두 정식 주소로 영구 이동(308)합니다.
//  - 같은 코드를 app/article/[id]/[slug]/page.tsx 에서도 그대로 사용합니다.
//  - 기사 본문·제목·작성자·배너를 서버에서 완성된 HTML로 보냅니다.
//  - NewsArticle / BreadcrumbList 구조화 데이터(JSON-LD)로 구글 뉴스·검색 결과에 기사 정보가 표시되게 합니다.
//  - DB에 저장된 번역본이 있는 언어만 ?lang=xx 주소로 hreflang 연결합니다.

import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { supabase } from '@/utils/supabase';
import ArticleClient from '../ArticleClient';
import Link from 'next/link';
import { listVideos, watchPath } from '@/lib/editorial-videos';
import { absoluteArticleImage, firstBodyImage, normalizeArticleBody } from '@/lib/article-body';
import {
  SITE_URL, SITE_NAME, LOGO_URL, DEFAULT_OG_IMAGE, UUID_RE, LANG_CODES,
  type Article,
  getDisplayText, stripHtml, articlePath, articleUrl, storedLanguages, parseHashtags, firstPublished, articleModified, publicHttpsUrl, jsonLd,
} from '@/lib/seo';

type Params = Promise<{ id: string; slug?: string }>;
type SearchParams = Promise<{ lang?: string }>;

// generateMetadata 와 페이지 본문이 같은 요청에서 DB를 두 번 조회하지 않도록 캐시
// id 자리에는 기사 번호(15) 또는 예전 UUID 가 올 수 있습니다.
const getArticle = cache(async (id: string): Promise<Article | null> => {
  const isNumber = /^[1-9][0-9]{0,9}$/.test(id);
  if (!isNumber && !UUID_RE.test(id)) return null;
  const { data } = await supabase
    .from('articles')
    .select('*')
    .eq(isNumber ? 'article_no' : 'id', id)
    .eq('is_published', true)
    .maybeSingle();
  if (!data) return null;
  const article = data as Article;
  article.content = normalizeArticleBody(article.content);
  article.image_url = absoluteArticleImage(article.image_url, SITE_URL) || null;
  if (article.translations) {
    for (const t of Object.values(article.translations)) {
      if (t && typeof t.content === 'string') t.content = normalizeArticleBody(t.content);
    }
  }
  return article;
});

function localized(article: Article, field: 'title' | 'content' | 'author_name' | 'author_bio' | 'image_alt' | 'seo_description', lang: string): string {
  if (lang !== 'en') {
    const v = article.translations?.[lang]?.[field];
    if (typeof v === 'string' && v.trim()) return v;
  }
  const base = (article as Record<string, unknown>)[field];
  return field === 'title' ? getDisplayText(base) : typeof base === 'string' ? base : '';
}

function articleDescription(article: Article, lang: string, size = 160) {
  const translationDescription = lang !== 'en' ? article.translations?.[lang]?.seo_description : article.seo_description;
  if (typeof translationDescription === 'string' && translationDescription.trim()) return stripHtml(translationDescription, size);
  const content = localized(article, 'content', lang);
  const paragraphs = [...content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => stripHtml(match[1], size)).filter(Boolean);
  const first = paragraphs.find((paragraph) => paragraph !== localized(article, 'title', lang));
  return first || stripHtml(content, size) || localized(article, 'title', lang);
}

function resolveLang(article: Article, requested?: string) {
  const langs = storedLanguages(article);
  const lang = requested && langs.includes(requested) ? requested : 'en';
  return { lang, langs };
}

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
  const authorName = localized(article, 'author_name', lang) || 'Editor-in-Chief';

  // 번역본이 저장된 언어끼리 서로 연결 (hreflang)
  const languages: Record<string, string> = {};
  for (const code of langs) languages[code] = articlePath(article, code);
  languages['x-default'] = articlePath(article);

  return {
    title: `${title} | ${SITE_NAME}`,
    description,
    keywords: keywords.length ? keywords : ['CEO', 'South Korea', 'Business', 'News', article.category],
    authors: [{ name: authorName }],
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
      locale: lang === 'zh-CN' ? 'zh_CN' : lang,
      publishedTime: firstPublished(article),
      modifiedTime: articleModified(article),
      section: article.category,
      authors: [authorName],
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

  // 정식 주소(/article/번호/영문-제목)가 아니면 정식 주소로 영구 이동 → 검색 순위가 한 주소로 모입니다.
  const canonicalPath = articlePath(article, requested);
  const [canonicalPathname] = canonicalPath.split('?');
  const { slug } = await params;
  const currentPathname = `/article/${id}${slug ? `/${slug}` : ''}`;
  if (decodeURIComponent(currentPathname) !== decodeURIComponent(canonicalPathname)) {
    permanentRedirect(canonicalPath);
  }

  // 요청한 언어가 저장된 번역이 아니면 화면에서는 자동번역(기존 기능)을 쓰고,
  // 검색엔진용 canonical 은 영어 원문을 가리킵니다.
  const { lang } = resolveLang(article, requested);
  const initialLang = LANG_CODES.find((code) => code === requested) || 'en';

  const title = localized(article, 'title', lang);
  const authorName = localized(article, 'author_name', lang) || 'Editor-in-Chief';
  const image = preferredImage(article, lang);
  const keywords = parseHashtags(article.hashtags);
  const plainBody = stripHtml(localized(article, 'content', lang), 5000);
  const authorUrl = publicHttpsUrl(article.author_url);
  const related = await supabase.from('articles').select('id, article_no, title')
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
      headline: title.length > 110 ? title.slice(0, 109) + '…' : title,
      description: articleDescription(article, lang, 300),
      ...(image ? { image: [image] } : {}),
      datePublished: firstPublished(article),
      dateModified: articleModified(article),
      inLanguage: lang,
      articleSection: article.category,
      keywords: keywords.join(', ') || undefined,
      wordCount: plainBody ? plainBody.split(/\s+/).length : undefined,
      isAccessibleForFree: true,
      author: [{
        '@type': 'Person',
        name: authorName,
        ...(authorUrl ? { url: authorUrl } : {}),
        ...(article.author_image_url ? { image: article.author_image_url } : {}),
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
      <ArticleClient initialArticle={article} articleId={article.id} initialLang={initialLang} />
      <nav aria-label="Related coverage" className="mx-auto w-full max-w-3xl border-t border-gray-200 px-4 py-8">
        <h2 className="font-serif text-2xl font-bold">More in {article.category}</h2>
        <ul className="my-4 space-y-3">
          {(related.data || []).map((story) => <li key={story.id}><Link href={articlePath(story)} className="font-semibold underline">{getDisplayText(story.title)}</Link></li>)}
          {relatedVideos.map((video) => <li key={video.slug}><Link href={watchPath(video)} className="font-semibold underline">Watch: {video.title}</Link></li>)}
        </ul>
        <div className="flex flex-wrap gap-4 text-sm font-bold underline"><Link href={`/news?category=${encodeURIComponent(article.category)}`}>{article.category} news</Link><Link href="/news">All news</Link><Link href="/about">About this publication</Link></div>
      </nav>
    </>
  );
}







