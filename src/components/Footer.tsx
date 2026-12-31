'use client';

import React from 'react';
import Link from 'next/link';
import AppLogo from '@/components/ui/AppLogo';
import { Analytics } from '@/lib/analytics';

type FooterLink = {
  label: string;
  href: string;
  /** Static asset served from /public (e.g. a PDF) rather than an app route. */
  file?: boolean;
};

type FooterGroup = 'explore' | 'products' | 'forBusiness' | 'company' | 'support' | 'legal';

const footerLinks: Record<FooterGroup, FooterLink[]> = {
  explore: [
    { label: 'Join the Chew Community', href: '/chew-community' },
    { label: 'Recipes', href: '/recipes' },
    { label: 'Community', href: '/community' },
    { label: 'Restaurants', href: '/restaurants' },
    { label: 'Creators', href: '/creators' },
    { label: 'Challenges', href: '/community#challenges' },
  ],
  products: [
    { label: 'See It. Cook It.', href: 'https://seeitcookit.com/', file: true },
    { label: 'Chef Pepe', href: '/chef-pepe' },
    { label: 'Creator Academy', href: '/creator-academy' },
  ],
  forBusiness: [
    { label: 'Creator Tools', href: '/creators' },
    { label: 'Restaurant Partners', href: '/restaurants#partners' },
    { label: 'Partnerships', href: '/contact?topic=partnership' },
    { label: 'Advertise', href: '/contact?topic=partnership' },
    { label: 'Affiliate Program', href: 'https://chewnetworkaffiliate.com/', file: true },
  ],
  company: [
    { label: 'About', href: '/about' },
    { label: 'Contact', href: '/contact' },
    { label: 'Careers', href: '/careers' },
    { label: 'Press', href: '/press' },
  ],
  support: [
    { label: 'Help Center', href: '/help' },
    { label: 'Accessibility', href: '/accessibility' },
    { label: 'Community Guidelines', href: '/community-guidelines' },
    { label: 'Report a Problem', href: '/contact?topic=report' },
  ],
  legal: [
    { label: 'Privacy Policy', href: '/privacy' },
    { label: 'Terms of Use', href: '/terms' },
    { label: 'SMS Terms', href: '/sms-terms' },
    { label: 'Cookie Settings', href: '/cookies' },
    { label: 'AI Disclosure', href: '/ai-disclosure' },
    { label: 'Sample Agreement', href: '/documents/Chew_Network_Participation_and_Service_Selection_Agreement_FINAL.pdf', file: true },
  ],
};

export default function Footer() {
  return (
    <footer className="bg-[#1a1f1b] text-white pt-16 pb-8 rounded-t-[3rem] lg:rounded-t-[4rem]" role="contentinfo">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        {/* Brand row */}
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-8 mb-12 pb-12 border-b border-white/10">
          <div className="max-w-sm">
            <div className="flex items-center gap-2 mb-4">
              <AppLogo size={32} />
              <span className="font-extrabold text-lg text-white">ChewNetwork</span>
            </div>
            <p className="text-white/60 text-sm leading-relaxed">
              Chew Network is a food-technology company building tools and communities that help people discover food, learn to cook, share what they create, and build food brands.
            </p>
          </div>

          {/* Link groups */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8">
            <div>
              <p className="text-white/40 text-xs uppercase tracking-widest mb-3 font-semibold">Explore</p>
              <ul className="space-y-2">
                {footerLinks?.explore?.map((l) => (
                  <li key={l?.label}>
                    <Link href={l?.href} onClick={() => Analytics?.footerLinkClick(l?.label)} className="text-white/70 hover:text-white text-sm transition-colors font-medium">
                      {l?.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-white/40 text-xs uppercase tracking-widest mb-3 font-semibold">Products</p>
              <ul className="space-y-2">
                {footerLinks?.products?.map((l) => (
                  <li key={l?.label}>
                    <Link href={l?.href} onClick={() => Analytics?.footerLinkClick(l?.label)} className="text-white/70 hover:text-white text-sm transition-colors font-medium">
                      {l?.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-white/40 text-xs uppercase tracking-widest mb-3 font-semibold">Business</p>
              <ul className="space-y-2">
                {footerLinks?.forBusiness?.map((l) => (
                  <li key={l?.label}>
                    {l?.file ? (
                      <a
                        href={l?.href}
                        onClick={() => Analytics?.footerLinkClick(l?.label)}
                        className="text-white/70 hover:text-white text-sm transition-colors font-medium"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${l?.label} (opens in a new tab)`}
                      >
                        {l?.label}
                      </a>
                    ) : (
                      <Link href={l?.href} onClick={() => Analytics?.footerLinkClick(l?.label)} className="text-white/70 hover:text-white text-sm transition-colors font-medium">
                        {l?.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-white/40 text-xs uppercase tracking-widest mb-3 font-semibold">Company</p>
              <ul className="space-y-2">
                {footerLinks?.company?.map((l) => (
                  <li key={l?.label}>
                    <Link href={l?.href} onClick={() => Analytics?.footerLinkClick(l?.label)} className="text-white/70 hover:text-white text-sm transition-colors font-medium">
                      {l?.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-white/40 text-xs uppercase tracking-widest mb-3 font-semibold">Support</p>
              <ul className="space-y-2">
                {footerLinks?.support?.map((l) => (
                  <li key={l?.label}>
                    <Link href={l?.href} onClick={() => Analytics?.footerLinkClick(l?.label)} className="text-white/70 hover:text-white text-sm transition-colors font-medium">
                      {l?.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-white/40 text-xs uppercase tracking-widest mb-3 font-semibold">Legal</p>
              <ul className="space-y-2">
                {footerLinks?.legal?.map((l) => (
                  <li key={l?.label}>
                    {l?.file ? (
                      <a
                        href={l?.href}
                        onClick={() => Analytics?.footerLinkClick(l?.label)}
                        className="text-white/70 hover:text-white text-sm transition-colors font-medium"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${l?.label} (PDF, opens in a new tab)`}
                      >
                        {l?.label}
                      </a>
                    ) : (
                      <Link href={l?.href} onClick={() => Analytics?.footerLinkClick(l?.label)} className="text-white/70 hover:text-white text-sm transition-colors font-medium">
                        {l?.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-white/40 text-sm">© 2026 Chew Network. All rights reserved.</p>
          <div className="flex items-center gap-4">
            {[
              /* The real accounts. The previous list was guessed from the brand
                 name and was wrong: youtube.com/@chewnetwork is "KapBeChewing",
                 an unrelated channel we were sending people to. TikTok and
                 Pinterest are dropped until a confirmed URL exists for them. */
              { label: 'Facebook', href: 'https://www.facebook.com/people/See-it-Cook-it/61598179321119/' },
              { label: 'Instagram', href: 'https://www.instagram.com/chefpepeai/' },
              { label: 'YouTube', href: 'https://www.youtube.com/@ChewNetworkTV' },
            ]?.map((social) => (
              <Link
                key={social?.label}
                href={social?.href}
                onClick={() => Analytics?.footerLinkClick(social?.label)}
                className="text-white/40 hover:text-white text-sm font-medium transition-colors"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`ChewNetwork on ${social?.label}`}
              >
                {social?.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
