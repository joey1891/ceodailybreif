import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listVideos, watchPath } from '@/lib/editorial-videos';
import { SITE_NAME } from '@/lib/seo';

export const metadata: Metadata = { title: `Editorial Videos | ${SITE_NAME}`, description: 'Watch reporting and analysis from CEO Daily Brief.', alternates: { canonical: '/videos' } };

export default function VideosPage() {
  const videos = listVideos();
  if (!videos.length) notFound();
  return <main className="mx-auto w-full max-w-4xl px-4 py-12">
    <Link href="/" className="font-bold underline">{SITE_NAME}</Link>
    <h1 className="my-6 font-serif text-4xl font-black">Editorial videos</h1>
    <ul className="grid gap-6 sm:grid-cols-2">
      {videos.map((video) => <li key={video.slug}>
        <Link href={watchPath(video)} className="block font-bold hover:underline">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={video.thumbnailUrl} alt="" loading="lazy" className="mb-3 aspect-video w-full rounded object-cover" />
          {video.title}
        </Link>
      </li>)}
    </ul>
  </main>;
}
