import type { Metadata } from 'next';
import Link from 'next/link';
import { jsonLd, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: `About & Editorial Contact | ${SITE_NAME}`,
  description: SITE_DESCRIPTION,
  alternates: { canonical: '/about' },
};

export default function AboutPage() {
  const editorEmail = process.env.PUBLIC_EDITORIAL_EMAIL?.trim();
  const email = editorEmail && /^[a-z0-9.!+_-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(editorEmail) ? editorEmail : null;
  const publisher = process.env.PUBLIC_PUBLISHER_NAME?.trim();
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({
        '@context': 'https://schema.org', '@type': 'AboutPage', '@id': `${SITE_URL}/about#about`,
        name: `About ${SITE_NAME}`, url: `${SITE_URL}/about`, mainEntity: { '@id': `${SITE_URL}/#organization` },
      }) }} />
      <Link href="/" className="text-sm font-bold underline">{SITE_NAME}</Link>
      <h1 className="mt-6 font-serif text-4xl font-black">About {SITE_NAME}</h1>
      <p className="mt-4 text-lg leading-relaxed">{SITE_DESCRIPTION}</p>
      {publisher && <p className="mt-4"><strong>Publisher:</strong> {publisher}</p>}
      {email && <section className="mt-8"><h2 className="font-serif text-2xl font-bold">Editorial contact</h2><p className="mt-2"><a href={`mailto:${email}`} className="underline">{email}</a></p></section>}
      <nav aria-label="Explore coverage" className="mt-8 flex flex-wrap gap-4 font-semibold underline">
        <Link href="/news">All news</Link><Link href="/news?category=ECONOMY">Economy</Link><Link href="/news?category=INDUSTRY">Industry</Link><Link href="/news?category=K-CULTURE">K-Culture</Link>
      </nav>
    </main>
  );
}
