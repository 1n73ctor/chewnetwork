'use client';

import React from 'react';
import { normaliseWebsiteUrl } from '@/lib/website';

export interface CreatorFormState {
  creatorProgramStatus: boolean;
  creatorBrandApproach: string;
  creatorWebsiteStatus: string;
  websiteUrl: string;
  creatorAffiliateStatus: string;
  creatorAiContentStatus: string;
  creatorSocialPlatforms: number;
  creator90dayStart: string;
}

export interface CreatorFieldsProps {
  creatorForm: CreatorFormState;
  setCreatorForm: (f: CreatorFormState) => void;
}

/**
 * The editable Creator Program fields, with no data loading in them.
 *
 * Split out so the exact markup an admin sees can be rendered for review
 * without a production login. Everything below the Creator Program toggle is
 * hidden until that toggle is on - including the two website fields.
 */
export default function CreatorFields({ creatorForm, setCreatorForm }: CreatorFieldsProps) {
  return (
    <>
              {/* Creator fields */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-sm text-white font-medium">Creator Program Active</label>
                  <button
                    onClick={() => setCreatorForm({ ...creatorForm, creatorProgramStatus: !creatorForm.creatorProgramStatus })}
                    className={`w-12 h-6 rounded-full flex items-center px-0.5 transition-all ${creatorForm.creatorProgramStatus ? 'bg-primary justify-end' : 'bg-border justify-start'}`}
                  >
                    <div className="w-5 h-5 rounded-full bg-white" />
                  </button>
                </div>

                {/* Deliberately ABOVE the Creator Program gate: an investor can
                    have a website without being in the Creator Program, and
                    behind the toggle an admin could not record one without
                    switching the whole programme on for them. */}
                <div>
                  <label className="text-xs text-muted-foreground font-medium mb-1.5 block">Website Address</label>
                  <input type="text" value={creatorForm.websiteUrl} onChange={(e) => setCreatorForm({ ...creatorForm, websiteUrl: e.target.value })} placeholder="e.g. chefpepe.com — leave blank if none" className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary" />
                  {creatorForm.websiteUrl.trim() && !normaliseWebsiteUrl(creatorForm.websiteUrl) && (
                    <p className="text-xs text-red-400 mt-1">
                      That is not a web address. It will not be saved.
                    </p>
                  )}
                </div>

                {creatorForm.creatorProgramStatus && (
                  <>
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">Brand Approach</label>
                      <select
                        value={creatorForm.creatorBrandApproach}
                        onChange={(e) => setCreatorForm({ ...creatorForm, creatorBrandApproach: e.target.value })}
                        className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary"
                      >
                        <option value="">Select...</option>
                        <option value="behind_the_scenes">Behind the Scenes</option>
                        <option value="you_are_the_brand">You Are the Brand</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">Website Status</label>
                      <input type="text" value={creatorForm.creatorWebsiteStatus} onChange={(e) => setCreatorForm({ ...creatorForm, creatorWebsiteStatus: e.target.value })} placeholder="e.g. IN DEVELOPMENT" className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">Affiliate Setup</label>
                      <input type="text" value={creatorForm.creatorAffiliateStatus} onChange={(e) => setCreatorForm({ ...creatorForm, creatorAffiliateStatus: e.target.value })} placeholder="e.g. IN PROGRESS" className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">AI Content Status</label>
                      <input type="text" value={creatorForm.creatorAiContentStatus} onChange={(e) => setCreatorForm({ ...creatorForm, creatorAiContentStatus: e.target.value })} placeholder="e.g. ACTIVE" className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">Social Platforms</label>
                      <input type="number" min="0" value={creatorForm.creatorSocialPlatforms} onChange={(e) => setCreatorForm({ ...creatorForm, creatorSocialPlatforms: parseInt(e.target.value) || 0 })} className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">90-Day Buildout Start Date</label>
                      <input type="date" value={creatorForm.creator90dayStart} onChange={(e) => setCreatorForm({ ...creatorForm, creator90dayStart: e.target.value })} className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary" />
                    </div>
                  </>
                )}
              </div>
    </>
  );
}
