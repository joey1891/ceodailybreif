import type { Metadata } from 'next';
import { ARCHIVE_PATH, getArchiveIndex, monthArchivePath, monthLabel, sectionArchivePath } from '@/lib/news-archive';
import { ArchiveFrame, ArchiveLinks, archiveMetadata } from './_archive';

export const revalidate = 3600;

const heading = 'News Archive';
const description = 'Browse published stories by section or by publication month in Korea Standard Time.';

export async function generateMetadata(): Promise<Metadata> {
  const archive = await getArchiveIndex();
  return {
    ...archiveMetadata(heading, description, ARCHIVE_PATH),
    ...(!archive.length && { robots: { index: false, follow: true } }),
  };
}

export default async function NewsArchivePage() {
  const archive = await getArchiveIndex();
  const sections = [...new Set(archive.flatMap(({ sections }) => sections))].sort((a, b) => a.localeCompare(b));

  return (
    <ArchiveFrame heading={heading} description={description}>
      <ArchiveLinks heading="Browse by section" links={sections.map((label) => ({ href: sectionArchivePath(label), label }))} />
      <ArchiveLinks heading="Browse by month" links={archive.map(({ month }) => ({ href: monthArchivePath(month), label: monthLabel(month) }))} />
      {!archive.length && <p>No published articles are available in the archive yet.</p>}
    </ArchiveFrame>
  );
}
