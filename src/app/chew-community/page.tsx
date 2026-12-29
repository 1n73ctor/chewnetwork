import React from 'react';
import type { Metadata } from 'next';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import ChewCommunity from '@/app/components/ChewCommunity';

export const metadata: Metadata = {
  title: 'Join the Chew Community — Chew Network',
  description:
    'Recipes, Chew Network news, AI food technology, community events and special announcements. Your seat at the table is free.',
  alternates: { canonical: '/chew-community' },
};

/**
 * The standalone home of the community form.
 *
 * NOT at /join, although the blueprint names that path: /join is already a
 * five-step account registration flow (account type, details, onboarding,
 * welcome) and putting a mailing-list form there would have replaced it.
 * Same component and same contact store as the homepage section either way -
 * there is still only one contact database, which is the part that mattered.
 */
export default function ChewCommunityPage() {
  return (
    <main className="bg-background">
      <Header />
      <section className="bg-[#1a2b1e] py-14 lg:py-20">
        <div className="mx-auto max-w-6xl px-6 lg:px-8">
          <h1 className="mb-8 text-center text-3xl font-extrabold text-white sm:text-4xl">
            Join the Chew Community
          </h1>
          <ChewCommunity variant="page" />
        </div>
      </section>
      <Footer />
    </main>);
}
