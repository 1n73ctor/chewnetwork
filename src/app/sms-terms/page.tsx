import React from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { SMS_CONSENT_TEXT } from '@/lib/community';

export const metadata = {
  title: 'SMS Terms & Conditions | Chew Network',
  description:
    'Terms for the Chew Community text message programme: message frequency, rates, how to stop, and how to get help.',
  alternates: { canonical: '/sms-terms' },
};

/**
 * DRAFT — not reviewed by counsel.
 *
 * Every section below exists because a US carrier, the CTIA Messaging
 * Principles, or the TCPA expects it on the page a consent checkbox links to.
 * Removing one is not a style decision: a campaign can be rejected at A2P
 * 10DLC registration, or suspended later, for a missing disclosure.
 *
 * The "What you agreed to" section quotes SMS_CONSENT_TEXT from
 * src/lib/community.ts rather than restating it, so the page and the tickbox
 * can never drift apart.
 */

const sections: { title: string; content: string }[] = [
  {
    title: 'About this programme',
    content: `The Chew Community text message programme is operated by Chew Network. It sends recurring automated marketing and promotional SMS/MMS messages: recipes, company news, product updates, community events and special offers.\n\nYou join the programme only by ticking the SMS consent box on a Chew Network form and providing your mobile number. We do not add anyone to this programme from a purchase, an email signup, or a list obtained from anyone else.`,
  },
  {
    title: 'What you agreed to',
    content: `When you ticked the SMS box, this is the wording you agreed to:\n\n“${SMS_CONSENT_TEXT}”\n\nWe keep a record of that agreement: the wording as it appeared at the time, the date and time, and the page you were on. If the wording changes, your record continues to show the version you actually saw.`,
  },
  {
    title: 'Consent is not a condition of anything',
    content: `You do not have to agree to text messages to join the Chew Community, to create an account, or to buy anything from us. Leaving the SMS box unticked costs you nothing else.`,
  },
  {
    title: 'Message frequency',
    content: `Message frequency varies. You can expect roughly 2 to 6 messages per month, and more around a launch or a community event.`,
  },
  {
    title: 'Message and data rates',
    content: `Message and data rates may apply. Those charges come from your mobile carrier under your own plan, not from Chew Network. If you are unsure what a message costs you, ask your carrier.`,
  },
  {
    title: 'How to stop',
    content: `Reply STOP to any message from us to leave the programme. You may also reply STOPALL, UNSUBSCRIBE, CANCEL, END or QUIT.\n\nWe will send one final message confirming you have been removed, and then nothing further. Stopping takes effect whether or not you later resubmit a form: re-entering your number does not put you back in the programme. To rejoin, reply START or tick the SMS box again and confirm by text.`,
  },
  {
    title: 'How to get help',
    content: `Reply HELP to any message from us for help and our contact details. You can also email privacy@chewnetwork.com at any time.`,
  },
  {
    title: 'Carriers and delivery',
    content: `Carriers are not liable for delayed or undelivered messages. Delivery is not guaranteed, and messages may be delayed or lost for reasons outside our control, including network conditions and your device.\n\nThis programme is available on most major US carriers. Carrier participation can change without notice.`,
  },
  {
    title: 'Eligibility',
    content: `You must be at least 18 years old, be the account holder or authorised user of the mobile number you provide, and provide a number issued in a country this programme serves.\n\nIf your mobile number changes or is reassigned, please reply STOP from the old number or email us, so that messages intended for you do not reach somebody else.`,
  },
  {
    title: 'Your privacy',
    content: `Your mobile number is used to send the messages described above and for nothing else. We do not sell it, and we do not share it with third parties for their own marketing. It is shared with our messaging provider only to the extent needed to deliver your messages.\n\nSee our Privacy Policy for how we handle personal information, and how to ask for a copy of yours or have it deleted.`,
  },
  {
    title: 'Changes to these terms',
    content: `We may update these terms. If a change materially alters what you agreed to, we will ask for your agreement again rather than relying on the old one. The date below shows when this page last changed.`,
  },
];

export default function SmsTermsPage() {
  return (
    <main className="bg-background min-h-screen">
      <Header />
      <div className="pt-28 pb-20 max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-10">
          <p className="text-xs font-bold uppercase tracking-widest text-primary mb-2">Legal</p>
          <h1 className="text-4xl font-extrabold text-foreground mb-3">SMS Terms &amp; Conditions</h1>
          <p className="text-muted-foreground">Last updated: December 30, 2026</p>
          <p className="text-muted-foreground mt-3 leading-relaxed">
            These terms cover the Chew Community text message programme. They apply only if you
            ticked the SMS box and gave us your mobile number — email subscribers are not covered
            by this page.
          </p>
        </div>

        <div className="space-y-8">
          {sections.map((section, i) => (
            <section key={i} className="border-b border-border pb-8 last:border-0">
              <h2 className="text-xl font-extrabold text-foreground mb-3">{section.title}</h2>
              {section.content.split('\n\n').map((para, j) => (
                <p key={j} className="text-muted-foreground leading-relaxed mb-3 last:mb-0 whitespace-pre-line">
                  {para}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Questions about the text message programme? Email{' '}
            <a href="mailto:privacy@chewnetwork.com" className="text-primary font-medium hover:underline">
              privacy@chewnetwork.com
            </a>{' '}
            or reply HELP to any message.
          </p>
        </div>

        <div className="mt-8 flex flex-col sm:flex-row gap-4">
          <Link href="/terms" className="btn-secondary text-sm text-center">Terms of Use</Link>
          <Link href="/privacy" className="btn-secondary text-sm text-center">Privacy Policy</Link>
          <Link href="/chew-community" className="btn-secondary text-sm text-center">Join the Chew Community</Link>
        </div>
      </div>
      <Footer />
    </main>
  );
}
