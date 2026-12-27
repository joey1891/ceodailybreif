import Link from 'next/link';
import { listVideos } from '@/lib/editorial-videos';
import { READER_EMAIL } from '@/lib/publication-contact';
import { SITE_NAME } from '@/lib/seo';

const groups = [
  { title: 'Publication', links: [['About the publisher', '/about'], ['Editorial standards', '/site-information#editorial'], ['AI and translations', '/about#translations']] },
  { title: 'Reader support', links: [['Contact the newsroom', `mailto:${READER_EMAIL}`], ['Request a correction', '/about#corrections'], ['Newsletter', '/subscribe'], ['Newsletter preferences', '/site-information#newsletter']] },
  { title: 'Explore', links: [['All news', '/news'], ['Monthly and section archives', '/news/archive'], ...(listVideos().length ? [['Editorial videos', '/videos']] : [])] },
  { title: 'Policies and help', links: [['Site use and copyright', '/site-information#site-use'], ['Privacy and browser storage', '/site-information#data'], ['Accessibility feedback', '/site-information#accessibility']] },
];

export default function SiteFooter() {
  return (
    <footer lang="en" className="mt-auto border-t border-gray-200 bg-gray-50 text-gray-700">
      <div className="mx-auto max-w-7xl px-4 py-10">
        <Link href="/" className="font-serif text-xl font-black text-gray-950">{SITE_NAME}</Link>
        <nav aria-label="Footer" className="mt-6 grid grid-cols-1 gap-6 min-[380px]:grid-cols-2 lg:grid-cols-4">
          {groups.map(({ title, links }) => (
            <div key={title}>
              <h2 className="font-bold text-gray-950">{title}</h2>
              <ul className="mt-2 space-y-2 text-sm">
                {links.map(([label, href]) => (
                  <li key={label}>{href.startsWith('mailto:') ? <a className="underline underline-offset-2" href={href}>{label}</a> : <Link className="underline underline-offset-2" href={href}>{label}</Link>}</li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <p className="mt-8 border-t border-gray-200 pt-4 text-xs">© {SITE_NAME}. See our <Link href="/site-information#site-use" className="underline">copyright and external links notice</Link>.</p>
      </div>
    </footer>
  );
}
