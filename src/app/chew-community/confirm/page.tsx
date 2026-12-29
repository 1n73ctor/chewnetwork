import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import Header from '@/components/Header';
import Footer from '@/components/Footer';

export const metadata: Metadata = {
  title: 'Confirm your email updates — Chew Network',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * The landing page for the double opt-in link.
 *
 * The token is spent server-side the moment the page is requested. An
 * expired, unknown or already-used token says so plainly rather than
 * pretending to have worked - somebody who thinks they confirmed and did not
 * will never understand why nothing arrives.
 */
async function confirm(token: string): Promise<{ ok: boolean; firstName: string | null }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !token) return { ok: false, firstName: null };

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase.rpc('community_confirm_email', { p_token: token });
  if (error) {
    console.error('[community] confirm failed:', error.message);
    return { ok: false, firstName: null };
  }
  const row = Array.isArray(data) ? data[0] : data;
  return { ok: row?.ok === true, firstName: row?.first_name ?? null };
}

async function Result({ token }: { token: string }) {
  const { ok, firstName } = await confirm(token);

  return (
    <div className="mx-auto max-w-lg rounded-2xl bg-[#f4f7f2] p-8 text-center shadow-2xl sm:p-10">
      <div className="mb-4 text-5xl">{ok ? '🎉' : '🤔'}</div>
      <h1 className="mb-3 text-2xl font-extrabold text-[#1a1f1b]">
        {ok
          ? `You’re confirmed${firstName ? `, ${firstName}` : ''}!`
          : 'We could not confirm that link'}
      </h1>
      <p className="mb-7 text-[15px] leading-relaxed text-[#1a1f1b]/75">
        {ok
          ? 'Your email updates are switched on. Recipes, community news, product updates and offers are on their way — and you can unsubscribe from any of them at any time.'
          : 'The link may have already been used, or it may have been copied incompletely. Joining again will send you a fresh one.'}
      </p>
      <Link href={ok ? '/' : '/chew-community'}
        className="inline-block rounded-xl bg-primary px-7 py-3 font-extrabold uppercase tracking-wide text-white transition-all hover:brightness-110">
        {ok ? 'Back to Chew Network' : 'Try joining again'}
      </Link>
    </div>);
}

export default async function ConfirmPage(
  { searchParams }: { searchParams: Promise<{ token?: string }> },
) {
  const { token } = await searchParams;

  return (
    <main className="bg-background">
      <Header />
      <section className="bg-[#1a2b1e] py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-6 lg:px-8">
          <Suspense fallback={
            <div className="mx-auto max-w-lg rounded-2xl bg-[#f4f7f2] p-10 text-center shadow-2xl">
              <p className="text-[#1a1f1b]/70">Confirming…</p>
            </div>
          }>
            <Result token={token ?? ''} />
          </Suspense>
        </div>
      </section>
      <Footer />
    </main>);
}
