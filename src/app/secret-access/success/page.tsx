import React from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { CheckCircleIcon } from '@heroicons/react/24/outline';

export const metadata = {
  title: 'You are a Founding member — Chew Network',
  // A receipt page has nothing to offer search engines and should not be
  // indexed with a session id in the URL.
  robots: { index: false, follow: true },
};

/**
 * Where Stripe returns the customer after a successful checkout.
 *
 * DELIBERATELY DOES NOT GRANT ANYTHING. Landing here only means the browser
 * followed Stripe's redirect; the session id in the URL is visible to the
 * customer and could be altered or shared. Membership is recorded by the
 * webhook, which is signed and comes from Stripe directly. This page is a
 * receipt, nothing more.
 */
export default function FoundingSuccessPage() {
  return (
    <main className="bg-background min-h-screen">
      <Header />
      <section className="pt-32 pb-24 px-4">
        <div className="max-w-xl mx-auto text-center">
          <CheckCircleIcon className="w-16 h-16 text-primary mx-auto mb-6" aria-hidden="true" />
          <h1 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight mb-4">
            You&apos;re in.
          </h1>
          <p className="text-muted-foreground leading-relaxed mb-8">
            Your Founding membership is being set up. Stripe has emailed your receipt, and your
            member dashboard — including your 50% lifetime referral link — unlocks shortly.
          </p>
          <div className="bg-card border border-border rounded-2xl p-6 text-left mb-8">
            <h2 className="font-bold text-foreground text-sm mb-3">What happens next</h2>
            <ul className="space-y-2 text-sm text-muted-foreground leading-relaxed">
              <li>• A receipt from Stripe lands in your inbox.</li>
              <li>• Your referral link and VIP beta access appear in your member dashboard.</li>
              <li>• You can cancel at any time from the plans page.</li>
            </ul>
          </div>
          <Link href="/" className="btn-primary text-sm px-6 py-3">
            Back to Chew Network
          </Link>
        </div>
      </section>
      <Footer />
    </main>
  );
}
