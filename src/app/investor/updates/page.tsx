'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppLayout from '@/components/portal/AppLayout';
import RichText from '@/components/RichText';
import { toPlainText } from '@/lib/richText';
import { investorService, type InvestorUpdate } from '@/lib/services/investorService';
import { NewspaperIcon, ChevronRightIcon } from '@heroicons/react/24/outline';

const categoryLabels: Record<string, string> = {
  see_it_cook_it: 'SEE IT. COOK IT.',
  chef_pepe: 'CHEF PEPE',
  technology: 'TECHNOLOGY',
  company: 'COMPANY',
  creators: 'CREATORS',
  restaurants: 'RESTAURANTS',
  milestones: 'MILESTONES',
  phase_2: 'PHASE 2',
  general: 'GENERAL',
};

const categoryColors: Record<string, string> = {
  see_it_cook_it: 'text-orange-400 bg-orange-400/10',
  chef_pepe: 'text-amber-400 bg-amber-400/10',
  technology: 'text-blue-400 bg-blue-400/10',
  company: 'text-purple-400 bg-purple-400/10',
  creators: 'text-green-400 bg-green-400/10',
  restaurants: 'text-red-400 bg-red-400/10',
  milestones: 'text-yellow-400 bg-yellow-400/10',
  phase_2: 'text-cyan-400 bg-cyan-400/10',
  general: 'text-gray-400 bg-gray-400/10',
};

function UpdatesSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div key={i} className="animate-pulse bg-card border border-border rounded-xl h-28" />
      ))}
    </div>
  );
}

function UpdatesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Set by the dashboard card, which links here instead of opening an update
  // in the corner of the dashboard.
  const requestedId = searchParams.get('update');

  const [updates, setUpdates] = useState<InvestorUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(requestedId);

  useEffect(() => {
    investorService.getUpdates().then((data) => {
      setUpdates(data);
      setLoading(false);
    });
  }, []);

  // A link that arrives while the page is already open still opens that update.
  useEffect(() => { setSelectedId(requestedId); }, [requestedId]);

  const selected = useMemo(
    () => (selectedId ? updates.find((u) => u.id === selectedId) ?? null : null),
    [selectedId, updates],
  );

  const openUpdate = (id: string) => {
    setSelectedId(id);
    // Keeps the address bar honest: refreshing or sharing reopens this update.
    router.replace(`/investor/updates?update=${encodeURIComponent(id)}`, { scroll: false });
  };

  const backToList = () => {
    setSelectedId(null);
    router.replace('/investor/updates', { scroll: false });
  };

  // A link naming an update that no longer exists, or is no longer published,
  // must not strand the reader on an empty screen.
  const missing = selectedId !== null && !loading && !selected;

  if (selected) {
    return (
      <div className="p-4 lg:p-6 max-w-3xl mx-auto space-y-4">
        <button onClick={backToList} className="text-sm text-primary hover:underline flex items-center gap-1">
          ← Back to Updates
        </button>
        <div className="bg-card border border-border rounded-xl p-6">
          <span className={`text-xs font-bold tracking-widest px-2 py-1 rounded-full ${categoryColors[selected.category] || 'text-gray-400 bg-gray-400/10'}`}>
            {categoryLabels[selected.category] || selected.category.toUpperCase()}
          </span>
          <h1 className="text-white text-xl font-bold mt-3 mb-1">{selected.title}</h1>
          <p className="text-muted-foreground text-sm mb-4">{selected.publishDate}</p>
          <div className="border-t border-border pt-4">
            <RichText html={selected.fullContent} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 max-w-4xl mx-auto space-y-4">
      <div>
        <h1 className="text-white text-2xl font-bold">Messages &amp; Updates</h1>
        <p className="text-muted-foreground text-sm mt-1">Private investor newsfeed from Chew Network</p>
      </div>

      {missing && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3">
          <p className="text-amber-300 text-sm">That update is no longer available. Here is everything else.</p>
        </div>
      )}

      {loading ? (
        <UpdatesSkeleton />
      ) : updates.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-8 text-center">
          <NewspaperIcon className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-white font-semibold mb-1">No Updates Yet</p>
          <p className="text-muted-foreground text-sm">Investor updates will appear here when published.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {updates.map((update) => (
            <button
              key={update.id}
              onClick={() => openUpdate(update.id)}
              className="w-full text-left bg-card border border-border rounded-xl p-5 hover:border-primary/40 hover:bg-primary/5 transition-all group"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`text-[10px] font-bold tracking-widest px-2 py-0.5 rounded-full ${categoryColors[update.category] || 'text-gray-400 bg-gray-400/10'}`}>
                      {categoryLabels[update.category] || update.category.toUpperCase()}
                    </span>
                    <span className="text-xs text-muted-foreground">{update.publishDate}</span>
                  </div>
                  <h3 className="text-white font-bold text-sm mb-1 group-hover:text-primary transition-colors">
                    {update.title}
                  </h3>
                  {/* Plain text on purpose: this preview is itself a button, so a
                      link inside it would be a link inside a button. */}
                  <p className="text-muted-foreground text-xs line-clamp-2">
                    {toPlainText(update.shortDescription) || toPlainText(update.fullContent)}
                  </p>
                </div>
                <ChevronRightIcon className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors flex-shrink-0 mt-1" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function InvestorUpdatesPage() {
  return (
    <AppLayout>
      {/* useSearchParams needs a boundary: without one the whole route is forced
          to client-side rendering at build time. */}
      <Suspense fallback={<div className="p-4 lg:p-6 max-w-4xl mx-auto"><UpdatesSkeleton /></div>}>
        <UpdatesContent />
      </Suspense>
    </AppLayout>
  );
}
