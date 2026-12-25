'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { loadMoreStories } from '@/app/home-actions';
import type { StoryCursor } from '@/lib/headlines';
import { firstPublished, type Article } from '@/lib/seo';
import HomeStoryCard from './HomeStoryCard';

export default function MoreStories({ pinned, excludedIds, initiallyAvailable }: {
  pinned: Article[]; excludedIds: string[]; initiallyAvailable: boolean;
}) {
  const [stories, setStories] = useState<Article[]>([]);
  const [visibleCount, setVisibleCount] = useState(0);
  const [cursor, setCursor] = useState<StoryCursor | null>(null);
  const [pinnedCount, setPinnedCount] = useState(0);
  const [hasMore, setHasMore] = useState(initiallyAvailable);
  const [pending, setPending] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const canShowMore = visibleCount < stories.length || hasMore;

  function collapse() {
    if (busy.current) return;
    setVisibleCount(0);
    setError('');
    setAnnouncement('Additional stories collapsed.');
    requestAnimationFrame(() => moreButton.current?.focus());
  }

  async function addRows() {
    if (busy.current || !canShowMore) return;
    // Same 640px breakpoint as the two-column card grid.
    const size = window.matchMedia('(min-width: 640px)').matches ? 6 : 3;
    const cached = Math.min(size, stories.length - visibleCount);
    if (cached === size || !hasMore) {
      setVisibleCount(visibleCount + cached);
      setError('');
      setAnnouncement(`${cached} ${cached === 1 ? 'story' : 'stories'} shown.`);
      return;
    }
    busy.current = true;
    setPending(true);
    setAnnouncement('');
    setError('');
    const requested = size - cached;
    const nextPinned = pinned.slice(pinnedCount, pinnedCount + requested);
    const totalPinned = pinnedCount + nextPinned.length;
    try {
      const page = totalPinned < pinned.length
        ? { stories: [], hasMore: true }
        : await loadMoreStories(cursor, excludedIds, requested - nextPinned.length);
      const last = page.stories.at(-1);
      if (last) setCursor({ publishedAt: firstPublished(last), id: last.id });
      setStories((previous) => [...previous, ...nextPinned, ...page.stories]);
      setPinnedCount(totalPinned);
      setHasMore(page.hasMore);
      const added = cached + nextPinned.length + page.stories.length;
      setVisibleCount(visibleCount + added);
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
      <div id="more-story-grid" aria-busy={pending} className={visibleCount ? 'grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-8' : ''}>
        {stories.slice(0, visibleCount).map((story) => <HomeStoryCard key={story.id} story={story} />)}
      </div>
      <div className={`flex flex-col items-center${visibleCount ? ' mt-6 sm:mt-8' : ''}`}>
        <div className="flex w-full max-w-sm flex-wrap justify-center gap-2">
        {canShowMore ? (
          <button ref={moreButton} type="button" aria-controls="more-story-grid" disabled={pending} onClick={addRows} className="flex-1 rounded border border-gray-400 bg-white px-5 py-3 text-xs font-bold uppercase tracking-widest hover:border-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-60">
            {pending ? 'Loading…' : 'More'}
          </button>
        ) : <Link href="/news" className="rounded border border-gray-400 px-5 py-3 text-xs font-bold uppercase tracking-widest hover:border-black">View all news →</Link>}
        {visibleCount > 0 && (
          <button type="button" aria-controls="more-story-grid" disabled={pending} onClick={collapse} className="rounded border border-gray-400 bg-white px-5 py-3 text-xs font-bold uppercase tracking-widest hover:border-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-60">
            Show less ↑
          </button>
        )}
        </div>
        <p role="status" className="sr-only">{announcement}</p>
        {error && <p role="alert" className="mt-2 text-center text-xs text-gray-700">{error}</p>}
      </div>
    </section>
  );
}
