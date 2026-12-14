-- ============================================================
-- Affiliate programme: commission on EVERY payment, not just the first.
-- ============================================================
--
-- WHAT CHANGED. 20261214140000 paid commission once per subscription and
-- enforced that with a UNIQUE constraint on stripe_subscription_id. The rule
-- is now 50% of every successful payment for as long as the subscriber stays,
-- so a subscription must be able to hold many rows - one per invoice.
--
-- THE IDEMPOTENCY KEY MOVES FROM THE SUBSCRIPTION TO THE INVOICE. Stripe
-- redelivers events, so something must stop one payment being paid twice.
-- That used to be the subscription; now it is the invoice, which is exactly
-- one per payment. Without this swap, either renewals are rejected by the old
-- constraint or a redelivered event pays a second time.
--
-- EXISTING ROWS KEEP A NULL stripe_invoice_id. They were written by the old
-- first-payment path, which never saw an invoice id. The unique index below is
-- partial for that reason: in Postgres several NULLs do not collide anyway,
-- but saying so explicitly keeps the intent readable. Those rows are still
-- counted, still payable, and still reversible.
--
-- HOW TO UNDO
--
--   DROP INDEX IF EXISTS public.affiliate_referrals_stripe_invoice_key;
--   DROP INDEX IF EXISTS public.affiliate_referrals_subscription_idx;
--   ALTER TABLE public.affiliate_referrals DROP COLUMN IF EXISTS stripe_invoice_id;
--   ALTER TABLE public.affiliate_referrals
--     ADD CONSTRAINT affiliate_referrals_stripe_subscription_id_key
--     UNIQUE (stripe_subscription_id);
--   -- (the re-add fails if renewals have already been recorded, which is the
--   -- point: it means money has been earned under the new rule.)
-- ============================================================

-- ------------------------------------------------------------
-- 1. One row per invoice
-- ------------------------------------------------------------

ALTER TABLE public.affiliate_referrals
  ADD COLUMN IF NOT EXISTS stripe_invoice_id TEXT;

COMMENT ON COLUMN public.affiliate_referrals.stripe_invoice_id IS
  'The Stripe invoice this commission was earned on. One invoice is one payment, so this is what stops a redelivered webhook paying twice. NULL on rows written before recurring commission existed.';

-- ------------------------------------------------------------
-- 2. Drop the one-per-subscription constraint
-- ------------------------------------------------------------
--
-- Dropped by name AND defensively by lookup: the constraint was created by the
-- inline UNIQUE on the column, so Postgres named it itself. If that name ever
-- differed, a hard-coded DROP would leave the old rule silently in force and
-- every renewal would be rejected.

ALTER TABLE public.affiliate_referrals
  DROP CONSTRAINT IF EXISTS affiliate_referrals_stripe_subscription_id_key;

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE nsp.nspname = 'public'
       AND rel.relname = 'affiliate_referrals'
       AND con.contype = 'u'
       AND (SELECT array_agg(att.attname::TEXT ORDER BY att.attname)
              FROM unnest(con.conkey) k
              JOIN pg_attribute att
                ON att.attrelid = con.conrelid AND att.attnum = k)
           = ARRAY['stripe_subscription_id']
  LOOP
    EXECUTE format('ALTER TABLE public.affiliate_referrals DROP CONSTRAINT %I', c.conname);
    RAISE NOTICE 'dropped one-per-subscription constraint %', c.conname;
  END LOOP;
END;
$$;

-- Still indexed, just no longer unique: the admin and portal views both read
-- a subscriber's history by subscription.
CREATE INDEX IF NOT EXISTS affiliate_referrals_subscription_idx
  ON public.affiliate_referrals (stripe_subscription_id);

-- ------------------------------------------------------------
-- 3. One commission per invoice, enforced
-- ------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS affiliate_referrals_stripe_invoice_key
  ON public.affiliate_referrals (stripe_invoice_id)
  WHERE stripe_invoice_id IS NOT NULL;

-- ------------------------------------------------------------
-- 4. Restate what the table holds
-- ------------------------------------------------------------

COMMENT ON TABLE public.affiliate_referrals IS
  'Commission earned when someone subscribes through an investor''s affiliate link. 50% of every successful payment, one row per invoice, for as long as the subscriber stays. Written solely by /api/founding/webhook.';

-- ------------------------------------------------------------
-- 5. Verify
-- ------------------------------------------------------------

DO $$
DECLARE
  still_unique INT;
  has_invoice_col INT;
  has_invoice_idx INT;
  existing_rows INT;
BEGIN
  SELECT COUNT(*) INTO still_unique
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
   WHERE nsp.nspname = 'public'
     AND rel.relname = 'affiliate_referrals'
     AND con.contype = 'u'
     AND (SELECT array_agg(att.attname::TEXT ORDER BY att.attname)
            FROM unnest(con.conkey) k
            JOIN pg_attribute att
              ON att.attrelid = con.conrelid AND att.attnum = k)
         = ARRAY['stripe_subscription_id'];
  IF still_unique > 0 THEN
    RAISE EXCEPTION 'recurring commission: stripe_subscription_id is still UNIQUE, renewals would be rejected';
  END IF;

  SELECT COUNT(*) INTO has_invoice_col
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'affiliate_referrals'
     AND column_name = 'stripe_invoice_id';
  IF has_invoice_col <> 1 THEN
    RAISE EXCEPTION 'recurring commission: stripe_invoice_id column is missing';
  END IF;

  SELECT COUNT(*) INTO has_invoice_idx
    FROM pg_indexes
   WHERE schemaname = 'public' AND tablename = 'affiliate_referrals'
     AND indexname = 'affiliate_referrals_stripe_invoice_key';
  IF has_invoice_idx <> 1 THEN
    RAISE EXCEPTION 'recurring commission: the per-invoice unique index is missing, a redelivered event could pay twice';
  END IF;

  SELECT COUNT(*) INTO existing_rows FROM public.affiliate_referrals;
  RAISE NOTICE 'recurring commission: ready. % existing referral row(s) carried over unchanged.', existing_rows;
END;
$$;
