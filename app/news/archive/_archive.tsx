import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ARCHIVE_PATH, type ArchiveArticle } from '@/lib/news-archive';
import { SITE_NAME, SITE_URL, articlePath, firstPublished, getDisplayText } from '@/lib/seo';

type ArchiveLink = { label: string; href: string };

export function archiveMetadata(heading: string, description: string, href: string): Metadata {
  const title = `${heading} | ${SITE_NAME}`;
  return {
    title, description,
    alternates: { canonical: href },
    openGraph: { title, description, url: SITE_URL + href, siteName: SITE_NAME, type: 'website' },
  };
}

export function ArchiveFrame({ heading, description, children }: {
  heading: string; description: string; children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 text-[#111111]">
      <header className="border-b-2 border-black py-8">
        <nav aria-label="Archive navigation" className="mb-4 flex flex-wrap gap-4 text-sm font-bold text-gray-600">
          <Link className="hover:underline" href="/">Home</Link>
          <Link className="hover:underline" href="/news">All News</Link>
          {heading !== 'News Archive' && <Link className="hover:underline" href={ARCHIVE_PATH}>News Archive</Link>}
        </nav>
        <h1 className="font-serif text-4xl font-black tracking-tight md:text-5xl">{heading}</h1>
        <p className="mt-3 text-gray-600">{description}</p>
      </header>
      <main className="space-y-10 py-8">{children}</main>
    </div>
  );
}

export function ArchiveLinks({ heading, links }: { heading: string; links: ArchiveLink[] }) {
  if (!links.length) return null;
  return (
    <section>
      <h2 className="mb-3 font-serif text-xl font-bold">{heading}</h2>
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {links.map(({ href, label }) => (
          <li key={href}><Link className="font-semibold text-red-800 underline underline-offset-4" href={href}>{label}</Link></li>
        ))}
      </ul>
    </section>
  );
}

const storyDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: 'short', day: 'numeric',
});

export function ArchiveArticles({ articles }: { articles: ArchiveArticle[] }) {
  return (
    <section>
      <h2 className="font-serif text-xl font-bold">Articles</h2>
      <ul className="divide-y divide-gray-200">
        {articles.map((article) => {
          const date = firstPublished(article);
          return (
            <li key={article.id} className="py-4">
              <p className="mb-1 text-xs font-semibold text-gray-600">
                <time dateTime={date}>{storyDate.format(new Date(date))}</time>
                {article.category && ` · ${article.category}`}
              </p>
              <Link className="font-serif text-xl font-bold hover:text-red-800 hover:underline" href={articlePath(article)}>
                {getDisplayText(article.title)}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
