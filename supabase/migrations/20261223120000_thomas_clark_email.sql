-- ============================================================
-- Correct Thomas Crowley Clark's address: thomascc12@ -> thomasccjr12@gmail.com
-- ============================================================
--
--   CN-000022  Thomas Crowley Clark
--     from  thomascc12@gmail.com     (login, record and profile all held this)
--     to    thomasccjr12@gmail.com
--
-- The new address is the old one with "jr" inserted before the digits. Only
-- CN-000022 held thomascc12@gmail.com, and the migration refuses unless it
-- finds exactly that address on a row named Thomas Crowley Clark.
--
-- NOTE FOR ANYONE READING THIS LATER. thomascc12@gmail.com appeared on the
-- client list used by 20261218120000 and matched in all three places, so this
-- is a change away from that list, made on a later instruction, not a
-- correction of a mistyped record.
--
-- ALL FOUR PLACES MOVE TOGETHER, in one migration: auth.users,
-- auth.identities, public.user_profiles and public.investors. Splitting Carmen
-- Mercer's correction across 20261202120000 / 20261204120000 left her unable
-- to sign in with her own address for two days.
--
-- WRITING TO auth.users FROM SQL is existing practice in this repo:
-- 20260821183433 and 20261116120000 INSERT into it, 20260828140000 and
-- 20260922120000 DELETE from it, and 20261204120000 / 20261217120000 /
-- 20261218120000 / 20261222120000 did exactly this update. GoTrue reads the
-- row on every sign-in and holds no cache that needs busting.
--
-- WHAT IS CLEARED AND WHY. A pending email change left in email_change /
-- email_change_token_new would let the old address be re-confirmed later and
-- silently undo this, so those fields are reset. email_confirmed_at is set if
-- absent: an unconfirmed account refuses sign-in however good the password is.
--
-- auth.identities.email is a GENERATED column in current GoTrue and cannot be
-- written directly, so identity_data is updated and the catalog is consulted
-- before the column itself.
--
-- THE PASSWORD IS NOT CHANGED. He keeps the password he has; only the address
-- he types changes. He must be told, or the old address will stop signing him
-- in with no explanation.
--
-- HOW TO UNDO
--
--   BEGIN;
--   UPDATE auth.users SET email = (SELECT old_login_email FROM archive.thomas_email_before_20261223)
--    WHERE id = (SELECT user_id FROM archive.thomas_email_before_20261223);
--   UPDATE public.user_profiles SET email = (SELECT old_profile_email FROM archive.thomas_email_before_20261223)
--    WHERE id = (SELECT user_id FROM archive.thomas_email_before_20261223);
--   UPDATE public.investors SET email = (SELECT old_record_email FROM archive.thomas_email_before_20261223)
--    WHERE id = (SELECT investor_row FROM archive.thomas_email_before_20261223);
--   COMMIT;
--   -- identity_data keeps the new address; GoTrue rebuilds it on next sign-in.
--
-- ============================================================

CREATE SCHEMA IF NOT EXISTS archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC;

DO $$
DECLARE
  v_cn        CONSTANT TEXT := 'CN-000022';
  v_who       CONSTANT TEXT := 'thomas crowley clark';
  v_old_email CONSTANT TEXT := 'thomascc12@gmail.com';
  v_new_email CONSTANT TEXT := 'thomasccjr12@gmail.com';

  v_investor  UUID;
  v_user      UUID;
  v_name      TEXT;
  v_login_now TEXT;
  v_rec_now   TEXT;
  v_n         INT;
  v_bad       TEXT;
  v_generated BOOLEAN;
BEGIN
  -- ----------------------------------------------------------
  -- Resolve the investor by investor_id, and check the name matches.
  -- ----------------------------------------------------------
  SELECT i.id,
         i.user_id,
         TRIM(COALESCE(i.first_name,'') || ' ' || COALESCE(i.last_name,'')),
         LOWER(TRIM(i.email))
    INTO v_investor, v_user, v_name, v_rec_now
    FROM public.investors i
   WHERE i.investor_id = v_cn;

  IF v_investor IS NULL THEN
    RAISE EXCEPTION 'No investor %. Nothing was changed.', v_cn;
  END IF;

  IF LOWER(TRIM(v_name)) <> v_who THEN
    RAISE EXCEPTION '% is %, not Thomas Crowley Clark. Nothing was changed.', v_cn, v_name;
  END IF;

  IF v_user IS NULL THEN
    RAISE EXCEPTION '% (%) has no linked account. Nothing was changed.', v_name, v_cn;
  END IF;

  SELECT LOWER(TRIM(u.email)) INTO v_login_now FROM auth.users u WHERE u.id = v_user;

  IF v_login_now IS NULL THEN
    RAISE EXCEPTION '% (%) points at account %, which does not exist. Nothing was changed.',
      v_name, v_cn, v_user;
  END IF;

  -- Already done (a re-run, or changed by hand): leave it alone.
  IF v_login_now = v_new_email AND v_rec_now = v_new_email THEN
    RAISE NOTICE '% (%) already holds % everywhere. Nothing to do.', v_name, v_cn, v_new_email;
    RETURN;
  END IF;

  -- ----------------------------------------------------------
  -- Refuse unless both sides hold exactly the reviewed address.
  -- ----------------------------------------------------------
  IF v_login_now <> v_old_email THEN
    RAISE EXCEPTION '% (%) signs in as %, not the reviewed %. Nothing was changed.',
      v_name, v_cn, v_login_now, v_old_email;
  END IF;

  IF v_rec_now <> v_old_email THEN
    RAISE EXCEPTION '% (%) has % in the back office, not the reviewed %. Nothing was changed.',
      v_name, v_cn, v_rec_now, v_old_email;
  END IF;

  -- ----------------------------------------------------------
  -- Nobody else may already hold the new address.
  -- ----------------------------------------------------------
  SELECT string_agg(i.investor_id, ', ') INTO v_bad
    FROM public.investors i
   WHERE LOWER(TRIM(i.email)) = v_new_email AND i.id <> v_investor;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another investor already holds % (%). Nothing was changed.', v_new_email, v_bad;
  END IF;

  SELECT string_agg(u.id::TEXT, ', ') INTO v_bad
    FROM auth.users u
   WHERE LOWER(TRIM(u.email)) = v_new_email AND u.id <> v_user;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another account already holds % (%). Nothing was changed.', v_new_email, v_bad;
  END IF;

  SELECT string_agg(p.id::TEXT, ', ') INTO v_bad
    FROM public.user_profiles p
   WHERE LOWER(TRIM(p.email)) = v_new_email AND p.id <> v_user;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another profile already holds % (%). Nothing was changed.', v_new_email, v_bad;
  END IF;

  -- ----------------------------------------------------------
  -- Archive what is being overwritten.
  -- ----------------------------------------------------------
  DROP TABLE IF EXISTS archive.thomas_email_before_20261223;
  CREATE TABLE archive.thomas_email_before_20261223 AS
  SELECT v_cn        AS investor_id,
         v_investor  AS investor_row,
         v_user      AS user_id,
         v_name      AS full_name,
         (SELECT email FROM auth.users           WHERE id = v_user)     AS old_login_email,
         (SELECT email FROM public.user_profiles WHERE id = v_user)     AS old_profile_email,
         (SELECT email FROM public.investors     WHERE id = v_investor)  AS old_record_email,
         v_new_email AS new_email,
         now()       AS archived_at;

  RAISE NOTICE 'BEFORE  % (%): login %, record %', v_name, v_cn, v_login_now, v_rec_now;

  -- ----------------------------------------------------------
  -- The login.
  -- ----------------------------------------------------------
  UPDATE auth.users SET
    email                       = v_new_email,
    email_confirmed_at          = COALESCE(email_confirmed_at, now()),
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
    RAISE EXCEPTION 'Rolled back - expected to update 1 account, updated %.', v_n;
  END IF;

  -- Identities, only if any exist.
  SELECT COUNT(*) INTO v_n FROM auth.identities WHERE user_id = v_user;
  IF v_n > 0 THEN
    UPDATE auth.identities
       SET identity_data = jsonb_set(COALESCE(identity_data, '{}'::jsonb),
                                     '{email}', to_jsonb(v_new_email)),
           updated_at    = now()
     WHERE user_id = v_user;

    SELECT is_generated = 'ALWAYS' INTO v_generated
      FROM information_schema.columns
     WHERE table_schema = 'auth' AND table_name = 'identities' AND column_name = 'email';

    IF COALESCE(v_generated, FALSE) = FALSE THEN
      EXECUTE format('UPDATE auth.identities SET email = %L WHERE user_id = %L',
                     v_new_email, v_user);
    END IF;
    RAISE NOTICE 'Updated % identity row(s).', v_n;
  ELSE
    RAISE NOTICE 'No identity rows for this account; nothing to update there.';
  END IF;

  -- The profile row carries its own copy of the address.
  UPDATE public.user_profiles SET email = v_new_email WHERE id = v_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'Updated % user_profiles row(s).', v_n;

  -- The back-office record.
  UPDATE public.investors SET email = v_new_email, updated_at = now() WHERE id = v_investor;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Rolled back - expected to update 1 investor row, updated %.', v_n;
  END IF;

  -- ----------------------------------------------------------
  -- Read it back rather than trust the writes.
  -- ----------------------------------------------------------
  SELECT string_agg(msg, E'\n  ') INTO v_bad FROM (
    SELECT format('investors.email is %s, expected %s', i.email, v_new_email) AS msg
      FROM public.investors i
     WHERE i.id = v_investor AND LOWER(TRIM(i.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    SELECT format('auth.users.email is %s, expected %s', u.email, v_new_email)
      FROM auth.users u
     WHERE u.id = v_user AND LOWER(TRIM(u.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    SELECT format('user_profiles.email is %s, expected %s', p.email, v_new_email)
      FROM public.user_profiles p
     WHERE p.id = v_user AND LOWER(TRIM(p.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    SELECT 'auth.users.email_confirmed_at is still null'
      FROM auth.users u WHERE u.id = v_user AND u.email_confirmed_at IS NULL
    UNION ALL
    SELECT format('a pending email change survived: %s', u.email_change)
      FROM auth.users u WHERE u.id = v_user AND COALESCE(u.email_change, '') <> ''
    UNION ALL
    -- Nothing may still answer to the old address.
    SELECT format('auth account %s still holds the old %s', u.id, u.email)
      FROM auth.users u WHERE LOWER(TRIM(u.email)) = v_old_email
    UNION ALL
    SELECT format('investor row %s still holds the old %s', i.investor_id, i.email)
      FROM public.investors i WHERE LOWER(TRIM(i.email)) = v_old_email
  ) checks;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION E'Rolled back - did not store as instructed:\n  %', v_bad;
  END IF;

  -- Every investor must still sign in with the address their record shows.
  SELECT string_agg(i.investor_id || ' (' || i.email || ' vs ' || u.email || ')', '; ')
    INTO v_bad
    FROM public.investors i
    JOIN auth.users u ON u.id = i.user_id
   WHERE LOWER(TRIM(u.email)) IS DISTINCT FROM LOWER(TRIM(i.email));

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Rolled back - these investors now differ: %', v_bad;
  END IF;

  RAISE NOTICE 'AFTER   % (%): login and record are now %. Password unchanged.',
    v_name, v_cn, v_new_email;
END;
$$;
