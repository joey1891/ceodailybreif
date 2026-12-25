import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listVideos, playerUrl, watchPath } from '@/lib/editorial-videos';
import { jsonLd, SITE_NAME, SITE_URL } from '@/lib/seo';

type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return listVideos().map(({ slug }) => ({ slug })); }

async function resolve(params: Props['params']) {
  const { slug } = await params;
  const video = listVideos().find((entry) => entry.slug === slug);
  if (!video) notFound();
  return video;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const video = await resolve(params);
  return {
    title: `${video.title} | ${SITE_NAME}`, description: video.description,
    alternates: { canonical: watchPath(video) },
    openGraph: { type: 'video.other', title: video.title, description: video.description, url: watchPath(video), images: [{ url: video.thumbnailUrl }], videos: [{ url: playerUrl(video) }] },
    robots: { 'max-image-preview': 'large', 'max-video-preview': -1 },
  };
}

export default async function WatchPage({ params }: Props) {
  const video = await resolve(params);
  const url = SITE_URL + watchPath(video);
  return <main className="mx-auto w-full max-w-4xl px-4 py-10">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({
      '@context': 'https://schema.org', '@type': 'VideoObject', '@id': `${url}#video`,
      name: video.title, description: video.description, thumbnailUrl: [video.thumbnailUrl], uploadDate: video.uploadDate,
      embedUrl: playerUrl(video), mainEntityOfPage: url, transcript: video.transcript,
    }) }} />
    <Link href="/videos" className="font-bold underline">Editorial videos</Link>
    <h1 className="my-5 font-serif text-3xl font-black sm:text-4xl">{video.title}</h1>
    <iframe className="aspect-video w-full rounded bg-black" src={playerUrl(video)} title={video.title} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
    <p className="mt-5 leading-relaxed">{video.description}</p>
    {video.relatedArticlePath && <Link href={video.relatedArticlePath} className="mt-4 inline-block font-bold underline">Read the related article</Link>}
    {video.transcript && <section className="mt-8"><h2 className="mb-3 text-xl font-bold">Transcript</h2><p className="whitespace-pre-wrap">{video.transcript}</p></section>}
  </main>;
}
