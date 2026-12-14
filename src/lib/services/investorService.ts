import { createClient } from '@/lib/supabase/client';

import { normalizeEmail } from '@/lib/email';
import { deleteDocumentFile } from '@/lib/documentStorage';

export { normalizeEmail };

export interface Investor {
  id: string;
  userId: string;
  investorId: string;
  certificateNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  accountStatus: string;
  joinDate: string;
  round: string;
  originalInvestment: number;
  /** Opening purchase plus every additional purchase. */
  totalInvestment: number;
  originalStakePrice: number;
  originalStakesPurchased: number;
  additionalStakesPurchased: number;
  currentStakesOwned: number;
  stakesSold: number;
  stakesTransferred: number;
  stakesRepurchased: number;
  ownershipPercentage: number;
  /** Subscriber goal as written, so a range like '3-6+' survives. */
  targetedSubscribers: string;
  /** Subscribers reached so far. A count. */
  totalSubscribers: number;
  /** Referral code behind this investor's affiliate link. */
  affiliateCode: string;
  /** The investor's own site. Empty means none yet. */
  websiteUrl: string;
  beneficiaryName: string;
  beneficiaryRelationship: string;
  beneficiaryEmail: string;
  beneficiaryPhone: string;
  beneficiaryAddress: string;
  beneficiaryUpdatedAt: string;
  creatorProgramStatus: boolean;
  creatorBrandApproach: string;
  creatorWebsiteStatus: string;
  creatorAffiliateStatus: string;
  creatorAiContentStatus: string;
  creatorSocialPlatforms: number;
  creator90dayStart: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StakeTransaction {
  id: string;
  investorId: string;
  transactionType: string;
  numberOfStakes: number;
  pricePerStake: number;
  grossAmount: number;
  transactionDate: string;
  round: string;
  notes: string;
  createdAt: string;
}

export interface InvestorDocument {
  id: string;
  investorId: string;
  documentType: string;
  documentTitle: string;
  fileUrl: string;
  uploadDate: string;
  visibility: string;
  isGlobal: boolean;
}

export interface InvestorReport {
  id: string;
  title: string;
  quarter: string;
  year: number;
  fileUrl: string;
  datePublished: string;
  audience: string;
}

export interface InvestorUpdate {
  id: string;
  title: string;
  thumbnailUrl: string;
  shortDescription: string;
  fullContent: string;
  category: string;
  publishDate: string;
  audience: string;
  isPublished: boolean;
  createdAt: string;
}

export interface HotlineSettings {
  id: string;
  phoneNumber: string;
  hours: string;
}

export interface PortalSettings {
  id: string;
  portalName: string;
  supportEmail: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowNewRegistrations: boolean;
  updatedAt: string;
}

export interface WelcomeKit {
  id: string;
  fileUrl: string;
  title: string;
  updatedAt: string;
}

function mapInvestor(row: any): Investor {
  return {
    id: row.id,
    userId: row.user_id,
    investorId: row.investor_id,
    certificateNumber: row.certificate_number,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone || '',
    accountStatus: row.account_status,
    joinDate: row.join_date,
    round: row.round,
    originalInvestment: Number(row.original_investment),
    // Falls back while the column is still being populated by the migration.
    totalInvestment: Number(row.total_investment ?? row.original_investment ?? 0),
    originalStakePrice: Number(row.original_stake_price),
    originalStakesPurchased: Number(row.original_stakes_purchased),
    additionalStakesPurchased: Number(row.additional_stakes_purchased),
    currentStakesOwned: Number(row.current_stakes_owned),
    stakesSold: Number(row.stakes_sold),
    stakesTransferred: Number(row.stakes_transferred),
    stakesRepurchased: Number(row.stakes_repurchased),
    ownershipPercentage: Number(row.ownership_percentage),
    // Both tolerate the column being absent, so a bundle deployed ahead of the
    // migration renders a blank target and a zero count instead of throwing.
    targetedSubscribers: row.targeted_subscribers || '',
    totalSubscribers: Number(row.total_subscribers || 0),
    // Empty while a bundle is deployed ahead of the affiliate migration; the
    // portal shows "not issued yet" rather than a broken link.
    affiliateCode: row.affiliate_code || '',
    websiteUrl: row.website_url || '',
    beneficiaryName: row.beneficiary_name || '',
    beneficiaryRelationship: row.beneficiary_relationship || '',
    beneficiaryEmail: row.beneficiary_email || '',
    beneficiaryPhone: row.beneficiary_phone || '',
    beneficiaryAddress: row.beneficiary_address || '',
    beneficiaryUpdatedAt: row.beneficiary_updated_at || '',
    creatorProgramStatus: row.creator_program_status || false,
    creatorBrandApproach: row.creator_brand_approach || '',
    creatorWebsiteStatus: row.creator_website_status || '',
    creatorAffiliateStatus: row.creator_affiliate_status || '',
    creatorAiContentStatus: row.creator_ai_content_status || '',
    creatorSocialPlatforms: row.creator_social_platforms || 0,
    creator90dayStart: row.creator_90day_start || '',
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTransaction(row: any): StakeTransaction {
  return {
    id: row.id,
    investorId: row.investor_id,
    transactionType: row.transaction_type,
    numberOfStakes: Number(row.number_of_stakes),
    pricePerStake: Number(row.price_per_stake),
    grossAmount: Number(row.gross_amount),
    transactionDate: row.transaction_date,
    round: row.round || '',
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

export const investorService = {
  async getMyInvestorProfile(): Promise<Investor | null> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data, error } = await supabase
      .from('investors')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) { console.error('getMyInvestorProfile error:', error.message); return null; }
    return data ? mapInvestor(data) : null;
  },

  /**
   * Just the account status for the signed-in user — used on the sign-in path,
   * where pulling the whole investor record would be wasted work. Returns null
   * for accounts with no investors row (admins, public members).
   */
  /**
   * Portal-wide settings, including whether maintenance mode is on. Readable
   * without a session, because the maintenance page has to render for someone
   * who never got as far as signing in.
   */
  async getPortalSettings(): Promise<PortalSettings | null> {
    const supabase = createClient();
    // Never rejects. Callers include the middleware gate and the maintenance
    // page itself, and every one of them treats null as "carry on as normal" —
    // a settings read that fails must not take the portal down, and must not
    // leave a page spinning forever on a promise nobody caught.
    let data: any = null;
    try {
      const res = await supabase
        .from('portal_settings')
        .select('*')
        .limit(1)
        .maybeSingle();
      if (res.error) { console.error('getPortalSettings error:', res.error.message); return null; }
      data = res.data;
    } catch (err) {
      console.error('getPortalSettings failed:', err);
      return null;
    }
    if (!data) return null;
    return {
      id: data.id,
      portalName: data.portal_name,
      supportEmail: data.support_email,
      maintenanceMode: Boolean(data.maintenance_mode),
      maintenanceMessage: data.maintenance_message,
      allowNewRegistrations: Boolean(data.allow_new_registrations),
      updatedAt: data.updated_at,
    };
  },

  async getMyAccountStatus(): Promise<string | null> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data, error } = await supabase
      .from('investors')
      .select('account_status')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) { console.error('getMyAccountStatus error:', error.message); return null; }
    return data?.account_status ?? null;
  },

  async getMyTransactions(): Promise<StakeTransaction[]> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    // Scoped explicitly rather than leaning on RLS alone: the policy also
    // grants admins every row, so an admin opening the investor portal would
    // otherwise see the whole company's transaction history as their own.
    const { data: investor } = await supabase
      .from('investors')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!investor) return [];

    const { data, error } = await supabase
      .from('stake_transactions')
      .select('*')
      .eq('investor_id', investor.id)
      .order('transaction_date', { ascending: false });
    if (error) { console.error('getMyTransactions error:', error.message); return []; }
    return (data || []).map(mapTransaction);
  },

  async getMyDocuments(): Promise<InvestorDocument[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('investor_documents')
      .select('*')
      .order('upload_date', { ascending: false });
    if (error) { console.error('getMyDocuments error:', error.message); return []; }
    return (data || []).map((row: any) => ({
      id: row.id,
      investorId: row.investor_id,
      documentType: row.document_type,
      documentTitle: row.document_title,
      fileUrl: row.file_url || '',
      uploadDate: row.upload_date,
      visibility: row.visibility,
      isGlobal: row.is_global,
    }));
  },

  async getReports(): Promise<InvestorReport[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('investor_reports')
      .select('*')
      .order('date_published', { ascending: false });
    if (error) { console.error('getReports error:', error.message); return []; }
    return (data || []).map((row: any) => ({
      id: row.id,
      title: row.title,
      quarter: row.quarter || '',
      year: row.year,
      fileUrl: row.file_url || '',
      datePublished: row.date_published,
      audience: row.audience,
    }));
  },

  async getUpdates(): Promise<InvestorUpdate[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('investor_updates')
      .select('*')
      .eq('is_published', true)
      .order('publish_date', { ascending: false });
    if (error) { console.error('getUpdates error:', error.message); return []; }
    return (data || []).map((row: any) => ({
      id: row.id,
      title: row.title,
      thumbnailUrl: row.thumbnail_url || '',
      shortDescription: row.short_description || '',
      fullContent: row.full_content || '',
      category: row.category,
      publishDate: row.publish_date,
      audience: row.audience,
      isPublished: row.is_published,
      createdAt: row.created_at,
    }));
  },

  async getHotlineSettings(): Promise<HotlineSettings | null> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('hotline_settings')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) { console.error('getHotlineSettings error:', error.message); return null; }
    return data ? { id: data.id, phoneNumber: data.phone_number, hours: data.hours } : null;
  },

  async getWelcomeKit(): Promise<WelcomeKit | null> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('welcome_kit')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) { console.error('getWelcomeKit error:', error.message); return null; }
    return data ? { id: data.id, fileUrl: data.file_url, title: data.title, updatedAt: data.updated_at } : null;
  },

  async updateBeneficiary(investorId: string, beneficiaryData: {
    beneficiaryName: string;
    beneficiaryRelationship: string;
    beneficiaryEmail: string;
    beneficiaryPhone: string;
    beneficiaryAddress: string;
  }): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase
      .from('investors')
      .update({
        beneficiary_name: beneficiaryData.beneficiaryName,
        beneficiary_relationship: beneficiaryData.beneficiaryRelationship,
        beneficiary_email: beneficiaryData.beneficiaryEmail,
        beneficiary_phone: beneficiaryData.beneficiaryPhone,
        beneficiary_address: beneficiaryData.beneficiaryAddress,
        beneficiary_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', investorId);
    if (error) { console.error('updateBeneficiary error:', error.message); return false; }
    return true;
  },

  async updateInvestorContact(investorId: string, data: { phone?: string }): Promise<boolean> {
    const supabase = createClient();
    const updates: any = { updated_at: new Date().toISOString() };
    if (data.phone !== undefined) updates.phone = data.phone;
    const { error } = await supabase.from('investors').update(updates).eq('id', investorId);
    if (error) { console.error('updateInvestorContact error:', error.message); return false; }
    return true;
  },
};

export const adminService = {
  async getAllInvestors(): Promise<Investor[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('investors')
      .select('*')
      .order('investor_id', { ascending: true });
    if (error) { console.error('getAllInvestors error:', error.message); return []; }
    return (data || []).map(mapInvestor);
  },

  async getInvestorById(id: string): Promise<Investor | null> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('investors')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) { console.error('getInvestorById error:', error.message); return null; }
    return data ? mapInvestor(data) : null;
  },

  /**
   * Creates the investor's login and links it to their record. Runs server-side
   * so the service-role key (if configured) stays off the client.
   */
  async createInvestorAccount(
    investorRowId: string,
    email: string,
    password?: string
  ): Promise<{ ok: boolean; error?: string; mustSetOwnPassword?: boolean }> {
    try {
      const res = await fetch('/api/admin/investors/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ investorRowId, email: normalizeEmail(email), password: password || undefined }),
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, error: body?.error || 'Could not create the login.' };
      return { ok: true, mustSetOwnPassword: body?.mustSetOwnPassword };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Network error.' };
    }
  },

  /**
   * Sets an investor's password directly, creating and linking their login
   * first if they have none. Routed through the server, which holds the
   * service-role key needed to write another user's password.
   */
  async setInvestorPassword(
    investorRowId: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; mode?: string; emailConfirmed?: boolean }> {
    try {
      const res = await fetch('/api/admin/investors/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ investorRowId, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: body?.error || 'Could not set the password.' };
      return { ok: true, mode: body?.mode, emailConfirmed: body?.emailConfirmed };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Network error.' };
    }
  },

  /** Emails a password-reset link that lands on the investor's settings page. */
  async sendPasswordReset(email: string): Promise<{ ok: boolean; error?: string }> {
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/investor/settings')}`;
    const { error } = await supabase.auth.resetPasswordForEmail(normalizeEmail(email), { redirectTo });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  },

  async createInvestor(investorData: Partial<Investor>): Promise<Investor | null> {
    const supabase = createClient();
    const { data: idData } = await supabase.rpc('generate_investor_id');
    const { data: certData } = await supabase.rpc('generate_certificate_number');
    const { data, error } = await supabase
      .from('investors')
      .insert({
        investor_id: idData,
        certificate_number: certData,
        first_name: investorData.firstName,
        last_name: investorData.lastName,
        email: normalizeEmail(investorData.email),
        phone: investorData.phone,
        round: investorData.round || 'Phase 1',
        original_investment: investorData.originalInvestment || 0,
        original_stake_price: investorData.originalStakePrice ?? 0.01,
        original_stakes_purchased: investorData.originalStakesPurchased || 0,
        current_stakes_owned: investorData.currentStakesOwned || 0,
        join_date: investorData.joinDate || new Date().toISOString().split('T')[0],
        account_status: 'active',
        // Same guards updateInvestor uses: a blank target is stored as NULL
        // rather than an empty string, so the portal has one thing to test
        // for, and a count that will not read as a number falls back to 0
        // instead of putting NaN into a bigint column.
        targeted_subscribers: String(investorData.targetedSubscribers ?? '').trim() || null,
        total_subscribers: Number.isFinite(Number(investorData.totalSubscribers))
          ? Math.max(0, Math.round(Number(investorData.totalSubscribers)))
          : 0,
      })
      .select()
      .single();
    if (error) { console.error('createInvestor error:', error.message); return null; }

    // Record the opening position in the ledger. recalculate_ownership derives
    // every stake figure from stake_transactions, so an investor without this
    // row would have their opening stakes zeroed by the first transaction added
    // against them.
    const openingStakes = investorData.originalStakesPurchased || 0;
    if (openingStakes > 0) {
      // ?? not ||: a derived price of 0 is legitimate and must not fall back.
      const pricePerStake = investorData.originalStakePrice ?? 0.01;
      const { error: txError } = await supabase.from('stake_transactions').insert({
        investor_id: data.id,
        transaction_type: 'purchase',
        number_of_stakes: openingStakes,
        price_per_stake: pricePerStake,
        gross_amount: investorData.originalInvestment || openingStakes * pricePerStake,
        transaction_date: data.join_date || new Date().toISOString().split('T')[0],
        round: data.round || 'Phase 1',
        notes: 'Opening position',
      });
      // The investor row is already correct on its own; a failed ledger write
      // is worth surfacing but not worth discarding the created investor.
      if (txError) console.error('createInvestor opening transaction error:', txError.message);
    }

    return mapInvestor(data);
  },

  async addTransaction(transaction: {
    investorId: string;
    transactionType: string;
    numberOfStakes: number;
    pricePerStake: number;
    grossAmount: number;
    transactionDate: string;
    round: string;
    notes: string;
  }): Promise<boolean> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('stake_transactions')
      .insert({
        investor_id: transaction.investorId,
        transaction_type: transaction.transactionType,
        number_of_stakes: transaction.numberOfStakes,
        price_per_stake: transaction.pricePerStake,
        gross_amount: transaction.grossAmount,
        transaction_date: transaction.transactionDate,
        round: transaction.round,
        notes: transaction.notes,
        created_by: user?.id,
      });
    if (error) { console.error('addTransaction error:', error.message); return false; }
    return true;
  },

  async getInvestorTransactions(investorId: string): Promise<StakeTransaction[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('stake_transactions')
      .select('*')
      .eq('investor_id', investorId)
      .order('transaction_date', { ascending: false });
    if (error) { console.error('getInvestorTransactions error:', error.message); return []; }
    return (data || []).map(mapTransaction);
  },

  async updateInvestor(id: string, updates: Partial<Investor>): Promise<boolean> {
    const supabase = createClient();
    const dbUpdates: any = {};
    if (updates.firstName !== undefined) dbUpdates.first_name = updates.firstName;
    if (updates.lastName !== undefined) dbUpdates.last_name = updates.lastName;
    if (updates.email !== undefined) dbUpdates.email = normalizeEmail(updates.email);
    if (updates.phone !== undefined) dbUpdates.phone = updates.phone;
    if (updates.accountStatus !== undefined) dbUpdates.account_status = updates.accountStatus;
    if (updates.round !== undefined) dbUpdates.round = updates.round;
    if (updates.notes !== undefined) dbUpdates.notes = updates.notes;
    if (updates.certificateNumber !== undefined) {
      dbUpdates.certificate_number = String(updates.certificateNumber).trim() || null;
    }
    // Only a real date; a half-typed box must not blank the stored one.
    if (updates.joinDate !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(updates.joinDate).trim())) {
      dbUpdates.join_date = String(updates.joinDate).trim();
    }
    if (updates.creatorProgramStatus !== undefined) dbUpdates.creator_program_status = updates.creatorProgramStatus;
    // Blank clears the target rather than storing an empty string, so the page
    // has one thing to test for when nothing has been set.
    if (updates.targetedSubscribers !== undefined) {
      dbUpdates.targeted_subscribers = String(updates.targetedSubscribers).trim() || null;
    }
    // A blank or unparseable count is left alone rather than silently zeroed.
    if (updates.totalSubscribers !== undefined && Number.isFinite(Number(updates.totalSubscribers))) {
      dbUpdates.total_subscribers = Math.max(0, Math.round(Number(updates.totalSubscribers)));
    }
    dbUpdates.updated_at = new Date().toISOString();
    const { error } = await supabase.from('investors').update(dbUpdates).eq('id', id);
    if (error) { console.error('updateInvestor error:', error.message); return false; }
    return true;
  },

  /**
   * Corrects an investor's opening position: the money, the credits, or both.
   *
   * original_investment, total_investment and current_stakes_owned are not
   * columns worth writing by hand. recalculate_ownership derives all three
   * from stake_transactions on every ledger change, so a figure typed onto the
   * investor row survives only until the next transaction touches that
   * investor. The correction therefore goes to the opening purchase row, which
   * is what those columns are summed from, and the trigger republishes the
   * totals itself.
   *
   * CREDITS ARE A TOTAL, NOT A ROW VALUE. current_stakes_owned is the opening
   * row plus every later purchase, transfer and adjustment, so an investor
   * with extra ledger entries would land on the wrong number if the figure
   * typed in were written straight onto the opening row. What is typed is
   * treated as the holding the admin wants to see, and the opening row is set
   * to whatever gets there. If the other entries already exceed it, nothing is
   * written and the caller is told why, rather than a negative row being
   * invented to force the total down.
   */
  async updateInvestorOpeningPosition(
    investorRowId: string,
    changes: { amount?: number; credits?: number }
  ): Promise<{ ok: boolean; error?: string }> {
    const { amount, credits } = changes;
    if (amount === undefined && credits === undefined) return { ok: true };
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) {
      return { ok: false, error: 'Investment amount must be zero or more.' };
    }
    if (credits !== undefined && (!Number.isFinite(credits) || credits < 0)) {
      return { ok: false, error: 'Credits must be zero or more.' };
    }

    const supabase = createClient();

    const { data: investor, error: invError } = await supabase
      .from('investors')
      .select('round, join_date, current_stakes_owned')
      .eq('id', investorRowId)
      .maybeSingle();
    if (invError) return { ok: false, error: invError.message };
    if (!investor) return { ok: false, error: 'No such investor.' };

    // The earliest purchase row is the opening position. Ordered the same way
    // the ledger migrations pick it, so the two can never disagree about which
    // row that is.
    const { data: rows, error: findError } = await supabase
      .from('stake_transactions')
      .select('id, number_of_stakes, gross_amount')
      .eq('investor_id', investorRowId)
      .eq('transaction_type', 'purchase')
      .order('transaction_date', { ascending: true })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1);
    if (findError) return { ok: false, error: findError.message };

    const opening = rows?.[0] as
      | { id: string; number_of_stakes: number; gross_amount: number }
      | undefined;
    const openingUnits = Number(opening?.number_of_stakes ?? 0);
    const openingGross = Number(opening?.gross_amount ?? 0);

    let nextUnits = openingUnits;
    if (credits !== undefined) {
      const wanted = Math.round(credits);
      // Everything the investor holds that does not come from the opening row.
      const elsewhere = Number(investor.current_stakes_owned ?? 0) - openingUnits;
      nextUnits = wanted - elsewhere;
      if (nextUnits < 0) {
        return {
          ok: false,
          error:
            `This investor already holds ${elsewhere.toLocaleString()} credits from other ledger ` +
            `entries, so the total cannot be set to ${wanted.toLocaleString()}. Adjust those ` +
            `entries first, or enter ${elsewhere.toLocaleString()} or more.`,
        };
      }
    }

    const nextGross =
      amount === undefined ? openingGross : Math.round(amount * 100) / 100;
    // The price the row now represents. No division when there are no credits
    // to divide by.
    const nextPrice = nextUnits > 0 ? Math.round((nextGross / nextUnits) * 1e8) / 1e8 : 0;

    if (opening) {
      const { error } = await supabase
        .from('stake_transactions')
        .update({
          gross_amount: nextGross,
          number_of_stakes: nextUnits,
          price_per_stake: nextPrice,
        })
        .eq('id', opening.id);
      if (error) return { ok: false, error: error.message };
    } else {
      // Nothing to correct. An opening row is created rather than writing the
      // investor row, because with no purchase row the trigger pins
      // total_investment to 0 and the correction would not survive.
      const { error } = await supabase.from('stake_transactions').insert({
        investor_id: investorRowId,
        transaction_type: 'purchase',
        number_of_stakes: nextUnits,
        price_per_stake: nextPrice,
        gross_amount: nextGross,
        transaction_date: investor?.join_date || new Date().toISOString().split('T')[0],
        round: investor?.round || 'Phase 1',
        notes: 'Opening position recorded by an administrator.',
      });
      if (error) return { ok: false, error: error.message };
    }

    // recalculate_ownership refreshes original_investment only when the
    // purchase rows carry units, so a holding of 0 credits needs it set here -
    // the same gap the 2026-11-20 restatement had to work around.
    if (nextUnits === 0) {
      const { error } = await supabase
        .from('investors')
        .update({ original_investment: nextGross, updated_at: new Date().toISOString() })
        .eq('id', investorRowId);
      if (error) return { ok: false, error: error.message };
    }

    return { ok: true };
  },

  async createAuditLog(action: string, investorId?: string, oldValue?: any, newValue?: any): Promise<void> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('audit_logs').insert({
      admin_user_id: user?.id,
      action,
      investor_id: investorId || null,
      old_value: oldValue ? JSON.stringify(oldValue) : null,
      new_value: newValue ? JSON.stringify(newValue) : null,
    });
  },

  /**
   * Sign-in history — successes and refusals — newest first.
   *
   * These share the audit_logs table with admin actions rather than living in
   * their own, because they are the same kind of record and the same admin-only
   * RLS applies. Filtering by action is what separates the two views.
   */
  async updatePortalSettings(settings: {
    portalName: string;
    supportEmail: string;
    maintenanceMode: boolean;
    maintenanceMessage: string;
    allowNewRegistrations: boolean;
  }): Promise<boolean> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: existing } = await supabase.from('portal_settings').select('id').limit(1).maybeSingle();
    if (!existing) { console.error('updatePortalSettings: no settings row'); return false; }

    const { error } = await supabase
      .from('portal_settings')
      .update({
        portal_name: settings.portalName,
        support_email: settings.supportEmail,
        maintenance_mode: settings.maintenanceMode,
        maintenance_message: settings.maintenanceMessage,
        allow_new_registrations: settings.allowNewRegistrations,
        updated_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id);

    if (error) { console.error('updatePortalSettings error:', error.message); return false; }
    return true;
  },

  async getLoginLogs(limit = 300): Promise<any[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .in('action', ['Investor Login', 'Admin Login', 'Login Failed'])
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) { console.error('getLoginLogs error:', error.message); return []; }
    return data || [];
  },

  async getAuditLogs(): Promise<any[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) { console.error('getAuditLogs error:', error.message); return []; }
    return data || [];
  },

  async uploadDocument(doc: {
    investorId?: string;
    documentType: string;
    documentTitle: string;
    fileUrl: string;
    isGlobal?: boolean;
  }): Promise<boolean> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('investor_documents').insert({
      investor_id: doc.investorId || null,
      document_type: doc.documentType,
      document_title: doc.documentTitle,
      file_url: doc.fileUrl,
      uploaded_by: user?.id,
      is_global: doc.isGlobal || false,
    });
    if (error) { console.error('uploadDocument error:', error.message); return false; }
    return true;
  },

  /**
   * Removes a document and, when the file lives in our bucket, the file too.
   *
   * The row goes first: an orphaned object in storage is harmless, whereas a
   * row pointing at a file that no longer exists is a broken download.
   */
  async deleteDocument(id: string, fileUrl?: string | null): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase.from('investor_documents').delete().eq('id', id);
    if (error) { console.error('deleteDocument error:', error.message); return false; }
    await deleteDocumentFile(fileUrl);
    return true;
  },

  async createReport(report: {
    title: string;
    quarter: string;
    year: number;
    fileUrl: string;
    datePublished: string;
    audience: string;
  }): Promise<boolean> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('investor_reports').insert({
      title: report.title,
      quarter: report.quarter,
      year: report.year,
      file_url: report.fileUrl,
      date_published: report.datePublished,
      audience: report.audience,
      published_by: user?.id,
    });
    if (error) { console.error('createReport error:', error.message); return false; }
    return true;
  },

  async editReport(id: string, report: Partial<{
    title: string;
    quarter: string;
    year: number;
    fileUrl: string;
    datePublished: string;
    audience: string;
  }>): Promise<boolean> {
    const supabase = createClient();
    const patch: Record<string, unknown> = {};
    if (report.title !== undefined) patch.title = report.title;
    if (report.quarter !== undefined) patch.quarter = report.quarter;
    if (report.year !== undefined) patch.year = report.year;
    if (report.fileUrl !== undefined) patch.file_url = report.fileUrl;
    if (report.datePublished !== undefined) patch.date_published = report.datePublished;
    if (report.audience !== undefined) patch.audience = report.audience;

    const { error } = await supabase.from('investor_reports').update(patch).eq('id', id);
    if (error) { console.error('editReport error:', error.message); return false; }
    return true;
  },

  async deleteReport(id: string): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase.from('investor_reports').delete().eq('id', id);
    if (error) { console.error('deleteReport error:', error.message); return false; }
    return true;
  },

  async createUpdate(update: {
    title: string;
    shortDescription: string;
    fullContent: string;
    category: string;
    publishDate: string;
    audience: string;
    sendSms: boolean;
    thumbnailUrl?: string;
  }): Promise<boolean> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('investor_updates').insert({
      title: update.title,
      short_description: update.shortDescription,
      full_content: update.fullContent,
      category: update.category,
      publish_date: update.publishDate,
      audience: update.audience,
      send_sms: update.sendSms,
      thumbnail_url: update.thumbnailUrl || null,
      published_by: user?.id,
      is_published: true,
    });
    if (error) { console.error('createUpdate error:', error.message); return false; }
    return true;
  },

  /** Edits an existing update. Only the fields passed are written. */
  async editUpdate(id: string, update: Partial<{
    title: string;
    shortDescription: string;
    fullContent: string;
    category: string;
    publishDate: string;
    audience: string;
    thumbnailUrl: string;
    isPublished: boolean;
  }>): Promise<boolean> {
    const supabase = createClient();
    const patch: Record<string, unknown> = {};
    if (update.title !== undefined) patch.title = update.title;
    if (update.shortDescription !== undefined) patch.short_description = update.shortDescription;
    if (update.fullContent !== undefined) patch.full_content = update.fullContent;
    if (update.category !== undefined) patch.category = update.category;
    if (update.publishDate !== undefined) patch.publish_date = update.publishDate;
    if (update.audience !== undefined) patch.audience = update.audience;
    if (update.thumbnailUrl !== undefined) patch.thumbnail_url = update.thumbnailUrl || null;
    if (update.isPublished !== undefined) patch.is_published = update.isPublished;

    const { error } = await supabase.from('investor_updates').update(patch).eq('id', id);
    if (error) { console.error('editUpdate error:', error.message); return false; }
    return true;
  },

  async deleteUpdate(id: string): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase.from('investor_updates').delete().eq('id', id);
    if (error) { console.error('deleteUpdate error:', error.message); return false; }
    return true;
  },

  async updateHotlineSettings(phoneNumber: string, hours: string): Promise<boolean> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: existing } = await supabase.from('hotline_settings').select('id').limit(1).maybeSingle();
    if (existing) {
      const { error } = await supabase.from('hotline_settings').update({
        phone_number: phoneNumber, hours, updated_by: user?.id, updated_at: new Date().toISOString(),
      }).eq('id', existing.id);
      if (error) { console.error('updateHotlineSettings error:', error.message); return false; }
    } else {
      const { error } = await supabase.from('hotline_settings').insert({
        phone_number: phoneNumber, hours, updated_by: user?.id,
      });
      if (error) { console.error('updateHotlineSettings error:', error.message); return false; }
    }
    return true;
  },

  async updateWelcomeKit(fileUrl: string, title: string): Promise<boolean> {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: existing } = await supabase.from('welcome_kit').select('id').limit(1).maybeSingle();
    if (existing) {
      const { error } = await supabase.from('welcome_kit').update({
        file_url: fileUrl, title, updated_by: user?.id, updated_at: new Date().toISOString(),
      }).eq('id', existing.id);
      if (error) { console.error('updateWelcomeKit error:', error.message); return false; }
    } else {
      const { error } = await supabase.from('welcome_kit').insert({
        file_url: fileUrl, title, updated_by: user?.id,
      });
      if (error) { console.error('updateWelcomeKit error:', error.message); return false; }
    }
    return true;
  },
};
