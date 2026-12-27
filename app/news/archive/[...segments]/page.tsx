import { notFound } from 'next/navigation';
import { cache } from 'react';
import {
  archiveSection, getArchiveArticles, getArchiveIndex, getArchiveSections, monthArchivePath,
  monthBounds, monthLabel, sectionArchivePath,
} from '@/lib/news-archive';
import { ArchiveArticles, ArchiveFrame, ArchiveLinks, archiveMetadata } from '../_archive';

export const revalidate = 3600;

// Build new month and section pages on demand rather than enumerating them at build time.
export function generateStaticParams() { return []; }

type Props = { params: Promise<{ segments: string[] }> };

const getPage = cache(async (first: string, second?: string) => {
  if (first === 'section') {
    if (!second) notFound();
    const section = archiveSection(second);
    if (!section) notFound();
    const months = (await getArchiveIndex()).filter(({ sections }) => sections.includes(section));
    if (!months.length) notFound();
    return {
      heading: `${section} News Archive`,
      description: `Browse published ${section} stories by publication month in Korea Standard Time.`,
      href: sectionArchivePath(section),
      linksHeading: 'Browse by month',
      links: months.map(({ month }) => ({ href: monthArchivePath(month, section), label: monthLabel(month) })),
    };
  }

  if (!monthBounds(first)) notFound();
  const section = second ? archiveSection(second) : undefined;
  if (section === null) notFound();
  const knownSections = await getArchiveSections();
  if (section && !knownSections.includes(section)) notFound();
  const articles = await getArchiveArticles(first, section);
  if (!articles.length) notFound();

  const label = monthLabel(first);
  const available = new Set(articles.map((article) => article.category));
  return {
    heading: section ? `${section} News Archive: ${label}` : `News Archive: ${label}`,
    description: `Published ${section ? `${section} stories` : 'stories'} from ${label}, in Korea Standard Time.`,
    href: monthArchivePath(first, section),
    linksHeading: section ? 'Explore the archive' : 'Browse this month by section',
    links: section
      ? [{ href: monthArchivePath(first), label: `All sections in ${label}` }, { href: sectionArchivePath(section), label: `All ${section} months` }]
      : knownSections.filter((name) => available.has(name)).map((name) => ({ href: monthArchivePath(first, name), label: name })),
    articles,
  };
});

async function resolvePage(params: Props['params']) {
  const { segments } = await params;
  if (!segments.length || segments.length > 2) notFound();
  return getPage(segments[0], segments[1]);
}

export async function generateMetadata({ params }: Props) {
  const page = await resolvePage(params);
  return archiveMetadata(page.heading, page.description, page.href);
}

export default async function ArchiveListingPage({ params }: Props) {
  const page = await resolvePage(params);
  return (
    <ArchiveFrame heading={page.heading} description={page.description}>
      <ArchiveLinks heading={page.linksHeading} links={page.links} />
      {'articles' in page && page.articles && <ArchiveArticles articles={page.articles} />}
    </ArchiveFrame>
  );
}
