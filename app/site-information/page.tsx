import type { Metadata } from 'next';
import Link from 'next/link';
import { PRIVACY_CONTACT_NAME, PUBLISHER_ADDRESS, PUBLISHER_NAME, READER_EMAIL } from '@/lib/publication-contact';
import { SITE_NAME } from '@/lib/seo';

export const metadata: Metadata = {
  title: `Editorial Standards & Site Information | ${SITE_NAME}`,
  description: 'Editorial standards, reader support, site use, and browser storage at CEO Daily Brief.',
  alternates: { canonical: '/site-information' },
};

const emailLink = `mailto:${READER_EMAIL}`;

export default function SiteInformation() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-12 leading-relaxed">
      <Link href="/" className="text-sm font-bold underline">{SITE_NAME}</Link>
      <h1 className="font-serif text-4xl font-black">Editorial Standards &amp; Site Information</h1>
      <section id="editorial" className="space-y-2">
        <h2 className="font-serif text-2xl font-bold">Editorial standards</h2>
        <p>We aim to report accurately, distinguish reporting from opinion, identify relevant source material and disclose sponsorship where it applies. If you spot a factual or translation error, <Link href="/about#corrections" className="underline">contact the newsroom</Link> with the article link and the passage in question.</p>
        <p>English is the reference edition. See our <Link href="/about#translations" className="underline">translation notice</Link> for how translations are labeled.</p>
      </section>
      <section id="newsletter" className="space-y-2">
        <h2 className="font-serif text-2xl font-bold">Newsletter preferences</h2>
        <p>To ask to stop receiving the newsletter or change the subscription address, write to <a className="underline" href={emailLink}>{READER_EMAIL}</a> from the subscribed address. Do not send passwords or identification documents.</p>
      </section>
      <section id="site-use" className="space-y-2">
        <h2 className="font-serif text-2xl font-bold">Site use, copyright and external links</h2>
        <p>You may link to our public articles. For republication, translation or other reuse beyond what is otherwise permitted, contact us first. Third-party images and material may have separate rights; check the credit on the item.</p>
        <p>Links to other sites can provide sources or context. Those sites control their own content and policies. When posting comments, stay on topic and do not post harassment, spam or another person&apos;s private information.</p>
      </section>
      <section id="data" className="space-y-2">
        <h2 className="font-serif text-2xl font-bold">Privacy and browser storage</h2>
        <p>{PUBLISHER_NAME} operates {SITE_NAME}. Its public address is {PUBLISHER_ADDRESS}.</p>
        <h3 className="pt-2 text-lg font-bold">Information we use and how long we retain it</h3>
        <dl className="space-y-3">
          <div><dt className="font-semibold">Newsletter</dt><dd>We use your email address to manage your subscription and send the newsletter. We retain it until you unsubscribe.</dd></div>
          <div><dt className="font-semibold">Comments</dt><dd>We use your display name, email address and comment text to operate the comment feature. Your display name and comment can be shown publicly. We retain the comment record until the comment is deleted or the commenting service ends, whichever comes first.</dd></div>
          <div><dt className="font-semibold">Reader inquiries</dt><dd>We use the email address and content you send to respond to your inquiry. We retain the inquiry record for one year after it is resolved.</dd></div>
        </dl>
        <h3 className="pt-2 text-lg font-bold">Browser storage and third-party resources</h3>
        <p>The site may remember the email used for commenting in browser storage. You can clear it in your browser settings. The site can load third-party scripts or embedded media on some pages.</p>
        <h3 className="pt-2 text-lg font-bold">Privacy contact</h3>
        <p>For privacy questions or to request access, correction or deletion, contact {PRIVACY_CONTACT_NAME} at <a className="underline" href={emailLink}>{READER_EMAIL}</a>.</p>
      </section>
      <section id="accessibility" className="space-y-2">
        <h2 className="font-serif text-2xl font-bold">Accessibility feedback</h2>
        <p>If a page, form or article is difficult to use, email <a className="underline" href={emailLink}>{READER_EMAIL}</a> with its link and a description of the issue.</p>
      </section>
    </main>
  );
}
