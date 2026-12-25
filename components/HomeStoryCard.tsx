import Link from 'next/link';
import { articlePath, getDisplayText, type Article } from '@/lib/seo';

export default function HomeStoryCard({ story }: { story: Article }) {
  const title = getDisplayText(story.title);
  return (
    <Link href={articlePath(story)}>
      <article className="group flex h-full min-w-0 flex-col">
        <div className="relative mb-3 aspect-[4/3] w-full overflow-hidden rounded bg-gray-100 sm:mb-4">
          {story.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={story.image_url} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover grayscale-[20%] transition-transform duration-700 group-hover:scale-[1.02]" />
          ) : <span aria-hidden="true" className="grid h-full place-items-center text-sm font-bold tracking-widest text-gray-500">CDB</span>}
        </div>
        <span className="mb-2 text-[10px] font-bold uppercase tracking-widest text-red-800 sm:text-xs">{story.category}</span>
        <h3 className="break-words font-serif text-xl font-bold leading-snug transition-colors group-hover:text-red-800 sm:text-lg">{title}</h3>
      </article>
    </Link>
  );
}
