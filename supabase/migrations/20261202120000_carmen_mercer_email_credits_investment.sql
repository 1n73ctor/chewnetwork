-- ============================================================
-- Carmen Mercer: corrected email, credits, investment, subscriber target
-- ============================================================
--
-- As instructed by the owner on 2026-12-02:
--
--   email                 carmen_mercer@yahoo.com -> carmen_mercer2025@yahoo.com
--   bonus credits         160,000
--   total investment      $4,000.00
--   targeted subscribers  50
--
-- WHY THE EMAIL WAS WRONG. The failed-login log holds 35 attempts against
-- carmen_mercer2025@yahoo.com, an address with no account at all, while her
-- investor row carried carmen_mercer@yahoo.com. She has been typing her real
-- address into a portal that had the other one on file, and the login screen
-- cannot tell "wrong password" from "no such address", so she got the same
-- generic refusal every time.
--
-- STORED LOWERCASE, DELIBERATELY. The owner wrote it as
-- "Carmen_Mercer2025@yahoo.com". investors.email is a case-sensitive UNIQUE
-- column and Supabase Auth stores addresses lowercased, which is why every
-- write path in the app runs normalizeEmail() first (see src/lib/email.ts).
-- Storing the capitalised form here would put the row out of step with the
-- login it belongs to.
--
-- THIS MIGRATION DOES NOT CHANGE HER LOGIN. auth.users is managed by GoTrue
-- and is not touched from SQL. Her auth account is still registered under
-- carmen_mercer@yahoo.com, so until that is changed too -- in the Supabase
-- dashboard under Authentication -> Users, or through the admin API -- she
-- must still sign in with the OLD address. Changing it there is the second
-- half of this fix and the whole point of it.
--
-- CREDITS AND MONEY ARE DERIVED, NOT STORED. current_stakes_owned and
-- total_investment are recomputed by recalculate_ownership() from the
-- stake_transactions ledger on every change, so writing those columns
-- directly would be reverted the next time her ledger moved. Her ledger is
-- restated to a single opening purchase row carrying both figures, the same
-- approach taken in 20261120130000 for three other investors.
--
--   160,000 credits for $4,000.00 -> $0.025 per credit exactly.
--
-- Her existing transaction date and round are kept rather than invented; only
-- the two figures change. Every row this replaces is archived first.
--
-- NOT TOUCHED: total_subscribers (the owner specified the target only),
-- user_id, join_date, certificate number, account status.
--
-- HOW TO UNDO
--
--   BEGIN;
--   DELETE FROM public.stake_transactions
--   WHERE investor_id IN (SELECT id FROM archive.investors_before_carmen_20261202);
--   INSERT INTO public.stake_transactions
--   SELECT * FROM archive.stake_transactions_replaced_carmen_20261202;
--   UPDATE public.investors i
--   SET email                = a.email,
--       targeted_subscribers = a.targeted_subscribers,
--       original_investment  = a.original_investment,
--       original_stake_price = a.original_stake_price
--   FROM archive.investors_before_carmen_20261202 a WHERE a.id = i.id;
--   COMMIT;
-- ============================================================

CREATE SCHEMA IF NOT EXISTS archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC;

DO $$
DECLARE
  v_old_email  TEXT := 'carmen_mercer@yahoo.com';
  v_new_email  TEXT := 'carmen_mercer2025@yahoo.com';
  v_credits    BIGINT := 160000;
  v_paid       NUMERIC(15,2) := 4000.00;
  v_target     TEXT := '50';
  v_price      NUMERIC(20,8) := ROUND(4000.00 / 160000, 8);  -- 0.02500000

  v_id         UUID;
  v_name       TEXT;
  v_n          INT;
  v_bad        TEXT;
  v_date       DATE;
  v_round      TEXT;
BEGIN
  -- ----------------------------------------------------------
  -- Resolve exactly one investor, by the old address.
  -- ----------------------------------------------------------
  SELECT COUNT(*) INTO v_n
  FROM public.investors WHERE LOWER(TRIM(email)) = v_old_email;

  IF v_n = 0 THEN
    RAISE EXCEPTION 'No investor on the database with email %. Nothing was changed.', v_old_email;
  ELSIF v_n > 1 THEN
    RAISE EXCEPTION '% matches % investors. Nothing was changed.', v_old_email, v_n;
  END IF;

  SELECT i.id, TRIM(COALESCE(i.first_name, '') || ' ' || COALESCE(i.last_name, ''))
  INTO v_id, v_name
  FROM public.investors i WHERE LOWER(TRIM(i.email)) = v_old_email;

  -- The address is the key, but a name that is not hers means the row is not
  -- the one the owner meant and this should stop rather than rewrite someone.
  IF LOWER(v_name) <> 'carmen mercer' THEN
    RAISE EXCEPTION 'Expected % to be Carmen Mercer, found "%". Nothing was changed.',
      v_old_email, v_name;
  END IF;

  -- The new address must not already belong to somebody else.
  SELECT string_agg(format('%s (%s)', i.email, i.investor_id), ', ') INTO v_bad
  FROM public.investors i
  WHERE LOWER(TRIM(i.email)) = v_new_email AND i.id <> v_id;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another investor already holds %: %. Nothing was changed.', v_new_email, v_bad;
  END IF;

  -- ----------------------------------------------------------
  -- Say what is there now, so the push output records the before state.
  -- ----------------------------------------------------------
  SELECT format('credits %s, original $%s, total $%s, target %s, email %s',
                i.current_stakes_owned, i.original_investment, i.total_investment,
                COALESCE(i.targeted_subscribers, 'NULL'), i.email)
  INTO v_bad FROM public.investors i WHERE i.id = v_id;
  RAISE NOTICE 'BEFORE  %: %', v_name, v_bad;

  SELECT COUNT(*) INTO v_n FROM public.stake_transactions WHERE investor_id = v_id;
  RAISE NOTICE 'BEFORE  % ledger row(s).', v_n;

  -- ----------------------------------------------------------
  -- Archive everything this overwrites.
  -- ----------------------------------------------------------
  CREATE TABLE archive.investors_before_carmen_20261202 AS
  SELECT i.* FROM public.investors i WHERE i.id = v_id;

  CREATE TABLE archive.stake_transactions_replaced_carmen_20261202 AS
  SELECT t.* FROM public.stake_transactions t WHERE t.investor_id = v_id;

  -- ----------------------------------------------------------
  -- Keep the date and round she already had.
  -- ----------------------------------------------------------
  SELECT t.transaction_date, t.round INTO v_date, v_round
  FROM public.stake_transactions t
  WHERE t.investor_id = v_id AND t.transaction_type = 'purchase'
  ORDER BY t.transaction_date, t.created_at, t.id
  LIMIT 1;

  SELECT COALESCE(v_date, i.join_date, CURRENT_DATE),
         COALESCE(NULLIF(v_round, ''), NULLIF(i.round, ''), 'Phase 1')
  INTO v_date, v_round
  FROM public.investors i WHERE i.id = v_id;

  -- ----------------------------------------------------------
  -- One purchase row carrying both figures.
  -- ----------------------------------------------------------
  DELETE FROM public.stake_transactions WHERE investor_id = v_id;

  INSERT INTO public.stake_transactions (
    investor_id, transaction_type, number_of_stakes, price_per_stake,
    gross_amount, transaction_date, round, notes)
  VALUES (
    v_id, 'purchase', v_credits, v_price, v_paid, v_date, v_round,
    'Set by the owner on 2026-12-02: '
      || to_char(v_credits, 'FM999,999,999') || ' credits for $'
      || to_char(v_paid, 'FM999,999,990.00') || '.');

  -- ----------------------------------------------------------
  -- Email and subscriber target.
  -- ----------------------------------------------------------
  UPDATE public.investors
  SET email                = v_new_email,
      targeted_subscribers = v_target,
      updated_at           = CURRENT_TIMESTAMP
  WHERE id = v_id;

  -- ----------------------------------------------------------
  -- Read it back rather than trust the writes.
  -- ----------------------------------------------------------
  SELECT string_agg(msg, E'\n  ') INTO v_bad FROM (
    SELECT format('credits are %s, expected %s', i.current_stakes_owned, v_credits) AS msg
    FROM public.investors i WHERE i.id = v_id AND i.current_stakes_owned IS DISTINCT FROM v_credits
    UNION ALL
    SELECT format('total_investment is %s, expected %s', i.total_investment, v_paid)
    FROM public.investors i WHERE i.id = v_id AND i.total_investment IS DISTINCT FROM v_paid
    UNION ALL
    SELECT format('original_investment is %s, expected %s', i.original_investment, v_paid)
    FROM public.investors i WHERE i.id = v_id AND i.original_investment IS DISTINCT FROM v_paid
    UNION ALL
    SELECT format('targeted_subscribers is %s, expected %s',
                  COALESCE(i.targeted_subscribers, 'NULL'), v_target)
    FROM public.investors i WHERE i.id = v_id AND i.targeted_subscribers IS DISTINCT FROM v_target
    UNION ALL
    SELECT format('email is %s, expected %s', i.email, v_new_email)
    FROM public.investors i WHERE i.id = v_id AND i.email IS DISTINCT FROM v_new_email
  ) checks;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION E'Rolled back - did not store as instructed:\n  %', v_bad;
  END IF;

  SELECT COUNT(*) INTO v_n FROM public.stake_transactions WHERE investor_id = v_id;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Rolled back - expected exactly one ledger row, found %.', v_n;
  END IF;

  SELECT format('credits %s, original $%s, total $%s, target %s, email %s',
                i.current_stakes_owned, i.original_investment, i.total_investment,
                i.targeted_subscribers, i.email)
  INTO v_bad FROM public.investors i WHERE i.id = v_id;
  RAISE NOTICE 'AFTER   %: %', v_name, v_bad;
  RAISE NOTICE 'REMINDER: her auth login is still registered under %. Change it in '
               'Authentication -> Users or she cannot sign in with the new address.',
               v_old_email;
END;
$$;
