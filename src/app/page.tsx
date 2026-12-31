import React from 'react';
import type { Metadata } from 'next';
import MeetChefPepe from '@/app/components/MeetChefPepe';

/**
 * The advertising and lead capture page, per the "Meet Chef Pepe" blueprint.
 *
 * The previous homepage — hero, search, the ecosystem sections and the Chew
 * Community form — is NOT deleted. It still serves, in full, at /home, and
 * is also kept on the branch backup/homepage-before-chef-pepe. Swapping back
 * is a one-line change here.
 *
 * Worth knowing: the blueprint's own launch priorities say to "keep
 * ChewNetwork.com as the corporate/community site" while describing this as
 * "TheChewNetwork.com — one-screen advertising and lead capture page". If
 * those are meant to be two different domains, this page belongs on the
 * other one and /home belongs here.
 */
export const metadata: Metadata = {
  alternates: { canonical: '/' },
  title: 'Meet Chef Pepe — Your AI Food Content Employee | Chew Network',
  description:
    'Automate your content. Unlock new ways to make money. Meet Chef Pepe, your AI food content employee — request a demonstration.',
  openGraph: {
    title: 'Would you like to be my boss?',
    description:
      'Automate your content. Unlock new ways to make money. Meet Chef Pepe, your AI food content employee.',
    type: 'website',
    images: [{ url: '/assets/images/chef-pepe-poster.jpg', width: 768, height: 512,
               alt: 'Chef Pepe in a professional restaurant kitchen' }],
  },
};

export default function HomePage() {
  return <MeetChefPepe />;
}
