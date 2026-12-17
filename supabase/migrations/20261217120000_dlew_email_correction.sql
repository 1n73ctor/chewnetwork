-- ============================================================
-- Correct one investor's address: dlew259@ -> dalew259@gmail.com
-- ============================================================
--
--   public.investors.email      dlew259@gmail.com -> dalew259@gmail.com
--   auth.users.email                 same
--   public.user_profiles.email       same
--
-- All three in one migration, unlike 20261202120000 / 20261204120000 which
-- split Carmen Mercer's correction in two and left her unable to sign in with
-- her own address for two days. The lesson from that pair is the reason this
-- one moves the login at the same time as the record.
--
-- THERE IS NO SEPARATE USERNAME. The portal signs in with email and password
-- (supabase.auth.signInWithPassword), so the address below IS the username.
-- "login username" and "profile" are the same string in three tables.
--
-- WRITING TO auth.users FROM SQL is existing practice in this repo, not
-- something introduced here: 20260821183433 and 20261116120000 INSERT into it,
-- 20260828140000 and 20260922120000 DELETE from it, and 20261204120000 did
-- exactly this update. GoTrue reads the row on every sign-in and holds no
-- cache that needs busting.
--
-- WHAT IS CLEARED AND WHY. A pending email change left in email_change /
-- email_change_token_new would let the old address be re-confirmed later and
-- silently undo this, so those fields are reset. email_confirmed_at is set if
-- absent: an unconfirmed account refuses sign-in however good the password is.
--
-- auth.identities is updated only if rows exist. identities.email is a
-- GENERATED column in current GoTrue and cannot be written directly, so
-- identity_data is updated and the catalog is consulted before the column.
--
-- THE PASSWORD IS NOT CHANGED. Moving the address does not reset it.
--
-- CASE. GoTrue stores addresses lowercased, so the comparison and the value
-- written are both lowercase. "Dalew259@gmail.com" and "dalew259@gmail.com"
-- are the same mailbox; sign-in lowercases what is typed, so either works.
--
-- HOW TO UNDO
--
--   BEGIN;
--   UPDATE auth.users SET email = 'dlew259@gmail.com'
--   WHERE id = (SELECT user_id FROM archive.dlew_email_before_20261217);
--   UPDATE public.user_profiles SET email = 'dlew259@gmail.com'
--   WHERE id = (SELECT user_id FROM archive.dlew_email_before_20261217);
--   UPDATE public.investors SET email = 'dlew259@gmail.com'
--   WHERE id = (SELECT investor_id FROM archive.dlew_email_before_20261217);
--   COMMIT;
-- ============================================================

CREATE SCHEMA IF NOT EXISTS archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC;

DO $$
DECLARE
  v_old_email TEXT := 'dlew259@gmail.com';
  v_new_email TEXT := 'dalew259@gmail.com';

  v_investor  UUID;
  v_user      UUID;
  v_name      TEXT;
  v_auth_mail TEXT;
  v_n         INT;
  v_bad       TEXT;
  v_generated BOOLEAN;
BEGIN
  -- ----------------------------------------------------------
  -- Resolve the investor row by the OLD address.
  -- ----------------------------------------------------------
  SELECT COUNT(*) INTO v_n
  FROM public.investors WHERE LOWER(TRIM(email)) = v_old_email;

  IF v_n > 1 THEN
    RAISE EXCEPTION '% matches % investor rows. Not guessing - nothing was changed.', v_old_email, v_n;
  END IF;

  IF v_n = 1 THEN
    SELECT i.id, i.user_id, TRIM(COALESCE(i.first_name,'') || ' ' || COALESCE(i.last_name,''))
    INTO v_investor, v_user, v_name
    FROM public.investors i WHERE LOWER(TRIM(i.email)) = v_old_email;
  END IF;

  -- ----------------------------------------------------------
  -- Resolve the auth account. It may be reachable by the investor's
  -- user_id, by the old address, or both - they must agree.
  -- ----------------------------------------------------------
  SELECT COUNT(*) INTO v_n FROM auth.users WHERE LOWER(TRIM(email)) = v_old_email;

  IF v_n > 1 THEN
    RAISE EXCEPTION '% matches % auth accounts. Not guessing - nothing was changed.', v_old_email, v_n;
  END IF;

  IF v_n = 1 THEN
    DECLARE
      v_by_email UUID;
    BEGIN
      SELECT id INTO v_by_email FROM auth.users WHERE LOWER(TRIM(email)) = v_old_email;

      IF v_user IS NOT NULL AND v_user <> v_by_email THEN
        RAISE EXCEPTION
          'The investor row points at auth account %, but % belongs to account %. Nothing was changed.',
          v_user, v_old_email, v_by_email;
      END IF;

      v_user := v_by_email;
    END;
  END IF;

  -- Nothing anywhere under that address is a stop, not a silent no-op.
  IF v_investor IS NULL AND v_user IS NULL THEN
    RAISE EXCEPTION
      'Nothing holds % - no investor row and no auth account. Check the address. Nothing was changed.',
      v_old_email;
  END IF;

  -- ----------------------------------------------------------
  -- Nobody else may already hold the new address.
  -- ----------------------------------------------------------
  SELECT string_agg(i.id::TEXT, ', ') INTO v_bad
  FROM public.investors i
  WHERE LOWER(TRIM(i.email)) = v_new_email
    AND (v_investor IS NULL OR i.id <> v_investor);

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another investor already holds %: %. Nothing was changed.', v_new_email, v_bad;
  END IF;

  SELECT string_agg(u.id::TEXT, ', ') INTO v_bad
  FROM auth.users u
  WHERE LOWER(TRIM(u.email)) = v_new_email
    AND (v_user IS NULL OR u.id <> v_user);

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another auth account already holds %: %. Nothing was changed.', v_new_email, v_bad;
  END IF;

  SELECT string_agg(p.id::TEXT, ', ') INTO v_bad
  FROM public.user_profiles p
  WHERE LOWER(TRIM(p.email)) = v_new_email
    AND (v_user IS NULL OR p.id <> v_user);

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Another user profile already holds %: %. Nothing was changed.', v_new_email, v_bad;
  END IF;

  SELECT u.email INTO v_auth_mail FROM auth.users u WHERE u.id = v_user;

  RAISE NOTICE 'BEFORE  investor % (%), auth % login %',
    COALESCE(v_name, '(no investor row)'), COALESCE(v_investor::TEXT, '-'),
    COALESCE(v_user::TEXT, '(none)'), COALESCE(v_auth_mail, '(none)');

  -- ----------------------------------------------------------
  -- Archive what is being overwritten.
  -- ----------------------------------------------------------
  DROP TABLE IF EXISTS archive.dlew_email_before_20261217;
  CREATE TABLE archive.dlew_email_before_20261217 AS
  SELECT v_investor AS investor_id,
         v_user     AS user_id,
         v_name     AS full_name,
         v_old_email AS old_email,
         v_auth_mail AS old_auth_email,
         (SELECT email FROM public.user_profiles WHERE id = v_user) AS old_profile_email,
         now() AS archived_at;

  -- ----------------------------------------------------------
  -- The investor record.
  -- ----------------------------------------------------------
  IF v_investor IS NOT NULL THEN
    UPDATE public.investors SET email = v_new_email, updated_at = now() WHERE id = v_investor;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'Rolled back - expected to update 1 investor row, updated %.', v_n;
    END IF;
    RAISE NOTICE 'Updated the investor record.';
  ELSE
    RAISE NOTICE 'No investor row under that address; only the login was moved.';
  END IF;

  -- ----------------------------------------------------------
  -- The login.
  -- ----------------------------------------------------------
  IF v_user IS NOT NULL THEN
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

    -- Identities, only if any exist.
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

    -- The profile row carries its own copy of the address.
    UPDATE public.user_profiles SET email = v_new_email WHERE id = v_user;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE 'Updated % user_profiles row(s).', v_n;
  ELSE
    RAISE NOTICE 'No auth account linked; the record was corrected but there is no login to move.';
  END IF;

  -- ----------------------------------------------------------
  -- Read it back rather than trust the writes.
  -- ----------------------------------------------------------
  SELECT string_agg(msg, E'\n  ') INTO v_bad FROM (
    SELECT format('investors.email is %s, expected %s', i.email, v_new_email) AS msg
    FROM public.investors i
    WHERE v_investor IS NOT NULL AND i.id = v_investor
      AND LOWER(TRIM(i.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    SELECT format('auth.users.email is %s, expected %s', u.email, v_new_email)
    FROM auth.users u
    WHERE v_user IS NOT NULL AND u.id = v_user
      AND LOWER(TRIM(u.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    SELECT 'auth.users.email_confirmed_at is still null'
    FROM auth.users u
    WHERE v_user IS NOT NULL AND u.id = v_user AND u.email_confirmed_at IS NULL
    UNION ALL
    SELECT format('a pending email change survived: %s', u.email_change)
    FROM auth.users u
    WHERE v_user IS NOT NULL AND u.id = v_user AND COALESCE(u.email_change, '') <> ''
    UNION ALL
    SELECT format('user_profiles.email is %s, expected %s', p.email, v_new_email)
    FROM public.user_profiles p
    WHERE v_user IS NOT NULL AND p.id = v_user
      AND LOWER(TRIM(p.email)) IS DISTINCT FROM v_new_email
    UNION ALL
    -- Nothing may still be answering to the old address.
    SELECT format('investors still holds the old address on row %s', i.id)
    FROM public.investors i WHERE LOWER(TRIM(i.email)) = v_old_email
    UNION ALL
    SELECT format('auth.users still holds the old address on account %s', u.id)
    FROM auth.users u WHERE LOWER(TRIM(u.email)) = v_old_email
  ) checks;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION E'Rolled back - did not store as instructed:\n  %', v_bad;
  END IF;

  RAISE NOTICE 'AFTER   %: record and login are now %. Password unchanged.',
    COALESCE(v_name, 'that account'), v_new_email;
END;
$$;
