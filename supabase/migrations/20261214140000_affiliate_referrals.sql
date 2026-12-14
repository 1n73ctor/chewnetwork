-- ============================================================
-- Affiliate programme: a referral code per investor, and the
-- commissions earned when someone subscribes through it.
-- ============================================================
--
-- WHAT IS BEING PAID: 50% of the FIRST payment only, once per subscription.
-- Renewals earn nothing. That is a deliberate choice, not an oversight - see
-- commission_amount below for how it is derived.
--
-- NOTHING HERE IS WRITTEN FROM THE BROWSER. Rows are inserted only by the
-- Stripe webhook at /api/founding/webhook, which runs server-side with the
-- service role key and so bypasses RLS. There is no INSERT or UPDATE policy
-- at all, which means a leaked anon key still cannot forge a commission.
--
-- HOW TO UNDO
--
--   DROP TABLE IF EXISTS public.affiliate_referrals;
--   DROP TRIGGER IF EXISTS investors_assign_affiliate_code ON public.investors;
--   DROP FUNCTION IF EXISTS public.assign_affiliate_code();
--   DROP FUNCTION IF EXISTS public.generate_affiliate_code();
--   ALTER TABLE public.investors DROP COLUMN IF EXISTS affiliate_code;
-- ============================================================

-- ------------------------------------------------------------
-- 1. A referral code on every investor
-- ------------------------------------------------------------

ALTER TABLE public.investors
  ADD COLUMN IF NOT EXISTS affiliate_code TEXT;

-- UNIQUE because the code is how an incoming visitor is resolved to one
-- investor. Two investors sharing a code would mean commission paid to
-- whichever row happened to be returned first.
CREATE UNIQUE INDEX IF NOT EXISTS investors_affiliate_code_key
  ON public.investors (affiliate_code)
  WHERE affiliate_code IS NOT NULL;

-- The alphabet deliberately omits I, L, O, 0 and 1. These codes get read off
-- a screen, written down and typed back in; a code that cannot be transcribed
-- without ambiguity sends the commission to nobody.
CREATE OR REPLACE FUNCTION public.generate_affiliate_code()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  candidate TEXT;
  i INT;
  attempts INT := 0;
BEGIN
  LOOP
    candidate := '';
    FOR i IN 1..8 LOOP
      candidate := candidate ||
        substr(alphabet, 1 + floor(random() * length(alphabet))::INT, 1);
    END LOOP;

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.investors WHERE affiliate_code = candidate
    );

    -- 31^8 is about 850 billion combinations against a few dozen investors,
    -- so this cannot realistically spin. If it somehow does, failing loudly
    -- beats looping forever inside a migration.
    attempts := attempts + 1;
    IF attempts > 50 THEN
      RAISE EXCEPTION 'generate_affiliate_code: no free code after 50 attempts';
    END IF;
  END LOOP;

  RETURN candidate;
END;
$$;

-- Every investor created from now on gets a code without anyone remembering to
-- ask for one. An investor with no code has no link and silently earns nothing.
CREATE OR REPLACE FUNCTION public.assign_affiliate_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.affiliate_code IS NULL THEN
    NEW.affiliate_code := public.generate_affiliate_code();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS investors_assign_affiliate_code ON public.investors;
CREATE TRIGGER investors_assign_affiliate_code
  BEFORE INSERT ON public.investors
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_affiliate_code();

-- Backfill, one row at a time on purpose: a single UPDATE would evaluate
-- generate_affiliate_code() against the snapshot taken before the statement
-- began, so two investors could be handed the same code in the same batch and
-- the unique index would abort the whole migration.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT id FROM public.investors WHERE affiliate_code IS NULL LOOP
    UPDATE public.investors
       SET affiliate_code = public.generate_affiliate_code()
     WHERE id = r.id;
  END LOOP;
END;
$$;

COMMENT ON COLUMN public.investors.affiliate_code IS
  'Referral code used in the investor''s affiliate link. Assigned automatically on insert.';

-- ------------------------------------------------------------
-- 2. The referrals themselves
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.affiliate_referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Who earns. ON DELETE RESTRICT, not CASCADE: deleting an investor must not
  -- silently erase a record of money that was owed to them.
  investor_id UUID NOT NULL REFERENCES public.investors(id) ON DELETE RESTRICT,

  -- The code as it was actually used. Kept alongside investor_id so the record
  -- still reads correctly if a code is ever reissued.
  affiliate_code TEXT NOT NULL,

  -- UNIQUE because the webhook upserts on it. Stripe redelivers events, and
  -- without this the same subscription would pay commission more than once.
  stripe_subscription_id TEXT UNIQUE,
  stripe_customer_id TEXT,
  stripe_session_id TEXT,

  -- The subscriber. Shown masked in the investor portal: the investor is
  -- entitled to know they earned, not to a third party's address.
  referred_email TEXT,

  plan TEXT,
  plan_name TEXT,

  -- Both in the smallest currency unit, exactly as Stripe reports it: 2900 is
  -- $29.00. gross_amount is what the customer actually paid, so a promotion
  -- code reduces it, and the commission follows what was really taken.
  --
  -- STRIPE'S PROCESSING FEE IS NOT DEDUCTED. On a $29.00 charge Stripe keeps
  -- roughly $1.14, so paying $14.50 away leaves about $13.36, not $14.50.
  gross_amount BIGINT NOT NULL DEFAULT 0,
  commission_amount BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'usd',

  -- confirmed: earned and payable.
  -- reversed:  the payment was refunded, so the commission is cancelled.
  -- paid:      settled by hand, outside this system.
  status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed', 'reversed', 'paid')),

  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Commission can never exceed what was taken, whatever a future caller
  -- believes. A bug upstream should fail here rather than create a debt.
  CONSTRAINT affiliate_referrals_commission_within_gross
    CHECK (commission_amount >= 0 AND commission_amount <= gross_amount)
);

CREATE INDEX IF NOT EXISTS affiliate_referrals_investor_idx
  ON public.affiliate_referrals (investor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS affiliate_referrals_status_idx
  ON public.affiliate_referrals (status);

-- ------------------------------------------------------------
-- 3. Row level security
-- ------------------------------------------------------------

ALTER TABLE public.affiliate_referrals ENABLE ROW LEVEL SECURITY;

-- An investor sees only rows they earned; an admin sees all. is_active_investor()
-- matches the rest of the portal, so a deactivated account stops seeing data
-- here at the same moment it stops seeing everything else.
DROP POLICY IF EXISTS affiliate_referrals_select_own ON public.affiliate_referrals;
CREATE POLICY affiliate_referrals_select_own
  ON public.affiliate_referrals
  FOR SELECT
  TO authenticated
  USING (
    (investor_id = public.get_my_investor_id() AND public.is_active_investor())
    OR public.is_admin_user()
  );

-- No INSERT or DELETE policy anywhere, by design. Only the webhook's service
-- role creates rows, and it bypasses RLS.
--
-- Admins may UPDATE, but only to record that a commission has been settled.
-- The policy alone cannot express that, because RLS applies to whole rows, so
-- the column privileges below do the actual narrowing: with UPDATE revoked on
-- the table and granted on just these two columns, an admin session cannot
-- rewrite commission_amount through PostgREST even by crafting the request by
-- hand. A commission that can be typed in is a commission that can be invented.
DROP POLICY IF EXISTS affiliate_referrals_admin_settle ON public.affiliate_referrals;
CREATE POLICY affiliate_referrals_admin_settle
  ON public.affiliate_referrals
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

REVOKE UPDATE ON public.affiliate_referrals FROM authenticated, anon;
GRANT UPDATE (status, paid_at) ON public.affiliate_referrals TO authenticated;
REVOKE INSERT, DELETE, TRUNCATE ON public.affiliate_referrals FROM authenticated, anon;

COMMENT ON TABLE public.affiliate_referrals IS
  'Commission earned when someone subscribes through an investor''s affiliate link. 50% of the first payment only. Written solely by /api/founding/webhook.';

-- ------------------------------------------------------------
-- 4. Verify
-- ------------------------------------------------------------

DO $$
DECLARE
  missing INT;
  dupes INT;
BEGIN
  SELECT COUNT(*) INTO missing FROM public.investors WHERE affiliate_code IS NULL;
  IF missing > 0 THEN
    RAISE EXCEPTION 'affiliate backfill: % investor(s) still have no code', missing;
  END IF;

  SELECT COUNT(*) INTO dupes FROM (
    SELECT affiliate_code FROM public.investors
    GROUP BY affiliate_code HAVING COUNT(*) > 1
  ) d;
  IF dupes > 0 THEN
    RAISE EXCEPTION 'affiliate backfill: % duplicated code(s)', dupes;
  END IF;

  RAISE NOTICE 'affiliate: % investor(s) now hold a unique referral code',
    (SELECT COUNT(*) FROM public.investors WHERE affiliate_code IS NOT NULL);
END;
$$;
