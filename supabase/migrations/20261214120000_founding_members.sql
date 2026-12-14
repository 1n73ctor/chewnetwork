-- ============================================================
-- Founding members: a local mirror of Stripe subscriptions
-- ============================================================
--
-- Written only by the Stripe webhook at /api/founding/webhook, which runs
-- server-side with the service role key. Nothing in the browser writes here.
--
-- STRIPE REMAINS THE SYSTEM OF RECORD. This table exists so the admin panel
-- can show who subscribed without calling Stripe on every page load. If the
-- two ever disagree, Stripe is right and this is stale - it is a cache with a
-- long memory, not an accounting record.
--
-- stripe_subscription_id IS UNIQUE because the webhook upserts on it. Stripe
-- redelivers events: the same checkout.session.completed can arrive more than
-- once, and without this constraint each retry would insert another row and
-- the member would appear to have subscribed repeatedly.
--
-- NO FOREIGN KEY TO investors OR auth.users. A Founding member is a customer
-- of See It. Cook It., not necessarily an investor or a portal account holder,
-- and most will be neither. The email is stored plainly so the two can be
-- matched by hand when they do overlap.
--
-- HOW TO UNDO
--
--   DROP TABLE IF EXISTS public.founding_members;
-- ============================================================

CREATE TABLE IF NOT EXISTS public.founding_members (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stripe_customer_id     TEXT,
  stripe_subscription_id TEXT UNIQUE,
  email                  TEXT,
  plan                   TEXT,
  plan_name              TEXT,
  -- In the smallest currency unit, exactly as Stripe reports it: 2900 is
  -- $29.00. Stored as sent rather than converted, so no rounding is invented.
  amount_total           BIGINT,
  currency               TEXT,
  status                 TEXT NOT NULL DEFAULT 'active',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS founding_members_email_idx
  ON public.founding_members (LOWER(TRIM(email)));
CREATE INDEX IF NOT EXISTS founding_members_status_idx
  ON public.founding_members (status);

ALTER TABLE public.founding_members ENABLE ROW LEVEL SECURITY;

-- Admins may read. Nobody may write through PostgREST at all: the service role
-- used by the webhook bypasses RLS, so no write policy is needed, and its
-- absence means a leaked anon key still cannot forge a membership.
DROP POLICY IF EXISTS founding_members_admin_read ON public.founding_members;
CREATE POLICY founding_members_admin_read
  ON public.founding_members
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());

COMMENT ON TABLE public.founding_members IS
  'Mirror of Stripe Founding subscriptions, written by /api/founding/webhook. Stripe is the system of record.';
