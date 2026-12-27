import type { Metadata } from 'next';
import Link from 'next/link';
import { PUBLISHER_ADDRESS, PUBLISHER_NAME, READER_EMAIL } from '@/lib/publication-contact';
import { jsonLd, LOGO_URL, publicEmail, publicTelephone, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: `About & Editorial Contact | ${SITE_NAME}`,
  description: SITE_DESCRIPTION,
  alternates: { canonical: '/about' },
};

export default function AboutPage() {
  const email = READER_EMAIL;
  const telephone = publicTelephone(process.env.PUBLIC_EDITORIAL_PHONE);
  const corrections = publicEmail(process.env.PUBLIC_CORRECTIONS_EMAIL) || email;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd([{
        '@context': 'https://schema.org', '@type': 'AboutPage', '@id': `${SITE_URL}/about#about`,
        name: `About ${SITE_NAME}`, url: `${SITE_URL}/about`, mainEntity: { '@id': `${SITE_URL}/#organization` },
      }, {
        '@context': 'https://schema.org', '@type': 'NewsMediaOrganization', '@id': `${SITE_URL}/#organization`,
        name: SITE_NAME, url: SITE_URL, logo: { '@type': 'ImageObject', url: LOGO_URL },
        ...(email || telephone ? { contactPoint: { '@type': 'ContactPoint', contactType: 'editorial', email, telephone } } : {}),
      }]) }} />
      <Link href="/" className="text-sm font-bold underline">{SITE_NAME}</Link>
      <h1 className="mt-6 font-serif text-4xl font-black">About {SITE_NAME}</h1>
      <p className="mt-4 text-lg leading-relaxed">{SITE_DESCRIPTION}</p>
      <section className="mt-8" aria-labelledby="publisher-heading">
        <h2 id="publisher-heading" className="font-serif text-2xl font-bold">Publisher and operator</h2>
        <p className="mt-2 font-semibold">{PUBLISHER_NAME}</p>
        <address className="not-italic">{PUBLISHER_ADDRESS}</address>
      </section>
      {(email || telephone) && <section id="contact" className="mt-8"><h2 className="font-serif text-2xl font-bold">Editorial contact &amp; reader inquiries</h2><address className="mt-2 space-y-1 not-italic">
        {email && <p><a href={`mailto:${email}`} className="underline">{email}</a></p>}
        {telephone && <p><a href={`tel:${telephone.replace(/[^+\d]/g, '')}`} className="underline">{telephone}</a></p>}
      </address></section>}
      <section id="translations" className="mt-8"><h2 className="font-serif text-2xl font-bold">Languages and translations</h2><p className="mt-2">English is the reference edition. AI-assisted translations are labeled. Earlier translations without a record of how they were produced are identified separately. Consult the English edition if wording differs.</p></section>
      {corrections && <section id="corrections" className="mt-8"><h2 className="font-serif text-2xl font-bold">Corrections</h2><p className="mt-2">To report an error, send the article link and the passage in question to <a href={`mailto:${corrections}`} className="underline">{corrections}</a>.</p></section>}
      <nav aria-label="Explore coverage" className="mt-8 flex flex-wrap gap-4 font-semibold underline">
        <Link href="/news">All news</Link><Link href="/news/archive">Monthly archive</Link><Link href="/news?category=ECONOMY">Economy</Link><Link href="/news?category=INDUSTRY">Industry</Link><Link href="/news?category=K-CULTURE">K-Culture</Link>
      </nav>
    </main>
  );
}
