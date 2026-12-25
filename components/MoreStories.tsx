'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { loadMoreStories } from '@/app/home-actions';
import type { StoryCursor } from '@/lib/headlines';
import type { Article } from '@/lib/seo';
import { firstPublished } from '@/lib/seo';
import HomeStoryCard from './HomeStoryCard';

export default function MoreStories({ pinned, excludedIds, initiallyAvailable }: {
  pinned: Article[]; excludedIds: string[]; initiallyAvailable: boolean;
}) {
  const [stories, setStories] = useState<Article[]>([]);
  const [cursor, setCursor] = useState<StoryCursor | null>(null);
  const [pinnedCount, setPinnedCount] = useState(0);
  const [hasMore, setHasMore] = useState(initiallyAvailable);
  const [pending, setPending] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);

  async function addRows() {
    if (busy.current || !hasMore) return;
    busy.current = true;
    setPending(true);
    setAnnouncement('');
    setError('');
    // Same 640px breakpoint as the two-column card grid.
    const size = window.matchMedia('(min-width: 640px)').matches ? 6 : 3;
    const nextPinned = pinned.slice(pinnedCount, pinnedCount + size);
    const totalPinned = pinnedCount + nextPinned.length;
    try {
      const page = totalPinned < pinned.length
        ? { stories: [], hasMore: true }
        : await loadMoreStories(cursor, excludedIds, size - nextPinned.length);
      const last = page.stories.at(-1);
      if (last) setCursor({ publishedAt: firstPublished(last), id: last.id });
      setStories((previous) => [...previous, ...nextPinned, ...page.stories]);
      setPinnedCount(totalPinned);
      setHasMore(page.hasMore);
      const added = nextPinned.length + page.stories.length;
      setAnnouncement(added ? `${added} ${added === 1 ? 'story' : 'stories'} added.` : 'No more stories.');
    } catch {
      setError('Could not load stories. Select More to try again.');
    } finally {
      setPending(false);
      busy.current = false;
    }
  }

  if (!initiallyAvailable) return null;
  return (
    <section aria-label="More stories">
      <div id="more-story-grid" aria-busy={pending} className={stories.length ? 'grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-8' : ''}>
        {stories.map((story) => <HomeStoryCard key={story.id} story={story} />)}
      </div>
      <div className={`flex flex-col items-center${stories.length ? ' mt-6 sm:mt-8' : ''}`}>
        {hasMore ? (
          <button type="button" aria-controls="more-story-grid" disabled={pending} onClick={addRows} className="w-full max-w-sm rounded border border-gray-400 bg-white px-5 py-3 text-xs font-bold uppercase tracking-widest hover:border-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-60">
            {pending ? 'Loading…' : 'More'}
          </button>
        ) : <Link href="/news" className="rounded border border-gray-400 px-5 py-3 text-xs font-bold uppercase tracking-widest hover:border-black">View all news →</Link>}
        <p role="status" className="sr-only">{announcement}</p>
        {error && <p role="alert" className="mt-2 text-center text-xs text-gray-700">{error}</p>}
      </div>
    </section>
  );
}
