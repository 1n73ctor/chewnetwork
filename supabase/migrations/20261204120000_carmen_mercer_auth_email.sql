-- ============================================================
-- Carmen Mercer: move her login to the corrected address
-- ============================================================
--
-- The second half of 20261202120000, which corrected her investor record but
-- deliberately left her login alone:
--
--   auth.users.email          carmen_mercer@yahoo.com -> carmen_mercer2025@yahoo.com
--   public.user_profiles.email      same
--
-- public.investors.email was already corrected on 2026-12-02. Until this runs
-- she must still sign in with the OLD address, which is the whole problem:
-- the failed-login log holds 35 attempts against the new address, which had
-- no account behind it.
--
-- THERE IS NO SEPARATE USERNAME. The portal signs in with email and password
-- (supabase.auth.signInWithPassword), so the address below IS her username.
--
-- WRITING TO auth.users FROM SQL is already the practice in this repo rather
-- than something introduced here: 20260821183433 and 20261116120000 INSERT
-- into it, and 20260828140000 and 20260922120000 DELETE from it. GoTrue reads
-- the row on every sign-in; it holds no cache that needs busting.
--
-- WHAT IS CLEARED AND WHY. A pending email change left in email_change /
-- email_change_token_new would let the old address be re-confirmed later and
-- silently undo this, so those fields are reset. email_confirmed_at is left
-- as it is if already set, and set if not: an unconfirmed account refuses
-- sign-in however good the password is.
--
-- auth.identities is handled only if she has any rows. Every account on this
-- project was created through the admin API and has none, but that is not
-- something to assume about production, so the rows are updated when present.
-- identities.email is a GENERATED column in current GoTrue and cannot be
-- written directly, so identity_data is updated and the catalog is consulted
-- before touching the column itself.
--
-- HER PASSWORD IS NOT CHANGED. Moving the address does not reset it. If she
-- does not know it, use Set Password in the admin panel afterwards.
--
-- HOW TO UNDO
--
--   BEGIN;
--   UPDATE auth.users SET email = 'carmen_mercer@yahoo.com'
--   WHERE id = (SELECT user_id FROM archive.carmen_auth_before_20261204);
--   UPDATE public.user_profiles SET email = 'carmen_mercer@yahoo.com'
--   WHERE id = (SELECT user_id FROM archive.carmen_auth_before_20261204);
--   UPDATE public.investors SET email = 'carmen_mercer@yahoo.com'
--   WHERE id = (SELECT investor_id FROM archive.carmen_auth_before_20261204);
--   COMMIT;
-- ============================================================

CREATE SCHEMA IF NOT EXISTS archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC;

DO $$
DECLARE
  v_old_email TEXT := 'carmen_mercer@yahoo.com';
  v_new_email TEXT := 'carmen_mercer2025@yahoo.com';

  v_investor  UUID;
  v_user      UUID;
  v_name      TEXT;
  v_current   TEXT;
  v_n         INT;
  v_bad       TEXT;
  v_generated BOOLEAN;
BEGIN
  -- ----------------------------------------------------------
  -- Resolve her investor row by the address 20261202120000 set.
  -- ----------------------------------------------------------
  SELECT COUNT(*) INTO v_n
  FROM public.investors WHERE LOWER(TRIM(email)) = v_new_email;

  IF v_n = 0 THEN
    RAISE EXCEPTION
      'No investor holds %. Has 20261202120000 been applied? Nothing was changed.', v_new_email;
  ELSIF v_n > 1 THEN
    RAISE EXCEPTION '% matches % investors. Nothing was changed.', v_new_email, v_n;
  END IF;

  SELECT i.id, i.user_id, TRIM(COALESCE(i.first_name,'') || ' ' || COALESCE(i.last_name,''))
  INTO v_investor, v_user, v_name
  FROM public.investors i WHERE LOWER(TRIM(i.email)) = v_new_email;

  IF LOWER(v_name) <> 'carmen mercer' THEN
    RAISE EXCEPTION 'Expected % to be Carmen Mercer, found "%". Nothing was changed.',
      v_new_email, v_name;
  END IF;

  IF v_user IS NULL THEN
    RAISE EXCEPTION
      'Carmen Mercer has no linked auth account, so there is no login to move. Nothing was changed.';
  END IF;

  -- ----------------------------------------------------------
  -- Check the auth account before touching it.
  -- ----------------------------------------------------------
  SELECT u.email INTO v_current FROM auth.users u WHERE u.id = v_user;

  IF v_current IS NULL THEN
    RAISE EXCEPTION 'Her investor row points at auth user %, which does not exist. Nothing was changed.', v_user;
  END IF;

  IF LOWER(TRIM(v_current)) = v_new_email THEN
    RAISE EXCEPTION 'Her login is already %. Nothing to do.', v_new_email;
  END IF;

  IF LOWER(TRIM(v_current)) <> v_old_email THEN
    RAISE EXCEPTION
      'Expected her login to be % but it is %. Not guessing - nothing was changed.',
      v_old_email, v_current;
  END IF;

  -- Nobody else may already hold the new address.
  SELECT string_agg(u.id::TEXT, ', ') INTO v_bad
  FROM auth.users u WHERE LOWER(TRIM(u.email)) = v_new_email AND u.id <> v_user;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another auth account already holds %: %. Nothing was changed.', v_new_email, v_bad;
  END IF;

  SELECT string_agg(p.id::TEXT, ', ') INTO v_bad
  FROM public.user_profiles p WHERE LOWER(TRIM(p.email)) = v_new_email AND p.id <> v_user;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another user profile already holds %: %. Nothing was changed.', v_new_email, v_bad;
  END IF;

  RAISE NOTICE 'BEFORE  % (auth %): login %', v_name, v_user, v_current;

  -- ----------------------------------------------------------
  -- Archive what is being overwritten.
  -- ----------------------------------------------------------
  CREATE TABLE archive.carmen_auth_before_20261204 AS
  SELECT v_investor AS investor_id, v_user AS user_id, v_current AS old_email,
         (SELECT email FROM public.user_profiles WHERE id = v_user) AS old_profile_email,
         now() AS archived_at;

  -- ----------------------------------------------------------
  -- Move the login.
  -- ----------------------------------------------------------
  UPDATE auth.users SET
    email                       = v_new_email,
    email_confirmed_at          = COALESCE(email_confirmed_at, now()),
    -- Drop any half-finished change so the old address cannot be reconfirmed.
    email_change                = '',
    email_change_token_new      = '',
    email_change_token_current  = '',
    email_change_sent_at        = NULL,
    email_change_confirm_status = 0,
    raw_user_meta_data          = CASE
      WHEN raw_user_meta_data ? 'email'
        THEN jsonb_set(raw_user_meta_data, '{email}', to_jsonb(v_new_email))
      ELSE raw_user_meta_data END,
    updated_at                  = now()
  WHERE id = v_user;

  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Rolled back - expected to update 1 auth account, updated %.', v_n;
  END IF;

  -- Identities, only if she has any.
  SELECT COUNT(*) INTO v_n FROM auth.identities WHERE user_id = v_user;
  IF v_n > 0 THEN
    UPDATE auth.identities
    SET identity_data = jsonb_set(COALESCE(identity_data, '{}'::jsonb), '{email}', to_jsonb(v_new_email)),
        updated_at    = now()
    WHERE user_id = v_user;

    SELECT is_generated = 'ALWAYS' INTO v_generated
    FROM information_schema.columns
    WHERE table_schema = 'auth' AND table_name = 'identities' AND column_name = 'email';

    IF COALESCE(v_generated, FALSE) = FALSE THEN
      EXECUTE format('UPDATE auth.identities SET email = %L WHERE user_id = %L', v_new_email, v_user);
    END IF;

    RAISE NOTICE 'Updated % identity row(s).', v_n;
  ELSE
    RAISE NOTICE 'No identity rows for this account; nothing to update there.';
  END IF;

  -- Her profile row, which carries its own copy of the address.
  UPDATE public.user_profiles SET email = v_new_email WHERE id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'Updated % user_profiles row(s).', v_n;

  -- ----------------------------------------------------------
  -- Read it back rather than trust the writes.
  -- ----------------------------------------------------------
  SELECT string_agg(msg, E'\n  ') INTO v_bad FROM (
    SELECT format('auth.users.email is %s, expected %s', u.email, v_new_email) AS msg
    FROM auth.users u WHERE u.id = v_user AND LOWER(TRIM(u.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    SELECT 'auth.users.email_confirmed_at is still null'
    FROM auth.users u WHERE u.id = v_user AND u.email_confirmed_at IS NULL
    UNION ALL
    SELECT format('a pending email change survived: %s', u.email_change)
    FROM auth.users u WHERE u.id = v_user AND COALESCE(u.email_change, '') <> ''
    UNION ALL
    SELECT format('user_profiles.email is %s, expected %s', p.email, v_new_email)
    FROM public.user_profiles p WHERE p.id = v_user AND LOWER(TRIM(p.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    SELECT format('investors.email is %s, expected %s', i.email, v_new_email)
    FROM public.investors i WHERE i.id = v_investor AND LOWER(TRIM(i.email)) IS DISTINCT FROM v_new_email
  ) checks;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION E'Rolled back - did not store as instructed:\n  %', v_bad;
  END IF;

  RAISE NOTICE 'AFTER   %: login is now %. Password unchanged.', v_name, v_new_email;
END;
$$;
