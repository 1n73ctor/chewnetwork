-- ============================================================
-- Correct two login addresses to the client list
-- ============================================================
--
-- An audit of all 57 investors against the authoritative client list found
-- 53 of 55 supplied addresses already correct in BOTH the login and the
-- back-office record. Two accounts sign in with a mistyped address:
--
--   CN-000007  Bonnie Burton   login burtonbonnie46@ymail.com  (name reversed)
--                              list  bonnieburton46@ymail.com
--   CN-000063  Michael Stock   login mzsfnan@earthlink.net     (missing "i")
--                              list  mzsfinan@earthlink.net
--
-- DIRECTION. The list is correct, so the LOGIN moves to the list address.
-- public.investors already holds the list address for both, which is why the
-- back office looks right while sign-in needs the typo. An earlier draft of
-- this fix went the other way - copying the typo into the record - and was
-- discarded once the client list settled which side was wrong.
--
-- RESOLVED BY investor_id, NOT BY ADDRESS. The record already holds the
-- target address, so resolving "the row that holds the old email" would find
-- the auth account and the investor row under different addresses. Each
-- investor is named by investor_id, with the login address that is expected
-- to be there; anything else aborts.
--
-- WRITING TO auth.users FROM SQL is existing practice in this repo:
-- 20260821183433 and 20261116120000 INSERT into it, 20260828140000 and
-- 20260922120000 DELETE from it, and 20261204120000 / 20261217120000 did
-- exactly this update. GoTrue reads the row on every sign-in and holds no
-- cache that needs busting.
--
-- ALL FOUR PLACES MOVE TOGETHER, in one migration. Splitting Carmen Mercer's
-- correction across 20261202120000 / 20261204120000 left her unable to sign
-- in with her own address for two days; that is the reason this one moves
-- auth.users, auth.identities, user_profiles and investors at once.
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
-- THE PASSWORDS ARE NOT CHANGED. Moving an address does not reset one. Both
-- clients keep the password they have; only the address they type changes.
--
-- CASE. GoTrue stores addresses lowercased and lowercases what is typed at
-- sign-in, so the list's "Mzsfinan@earthlink.net" and "mzsfinan@earthlink.net"
-- are the same mailbox and either spelling will sign in.
--
-- HOW TO UNDO
--
--   BEGIN;
--   UPDATE auth.users u SET email = a.old_login_email
--     FROM archive.login_email_before_20261218 a WHERE u.id = a.user_id;
--   UPDATE public.user_profiles p SET email = a.old_profile_email
--     FROM archive.login_email_before_20261218 a WHERE p.id = a.user_id;
--   UPDATE public.investors i SET email = a.old_record_email
--     FROM archive.login_email_before_20261218 a WHERE i.id = a.investor_row;
--   COMMIT;
--   -- identity_data keeps the new address; GoTrue rebuilds it on next sign-in.
--
-- ============================================================

CREATE SCHEMA IF NOT EXISTS archive;
REVOKE ALL ON SCHEMA archive FROM PUBLIC;

DO $$
DECLARE
  -- investor_id, the login address expected to be there now, the list address
  v_fix CONSTANT TEXT[][] := ARRAY[
    ARRAY['CN-000007', 'burtonbonnie46@ymail.com', 'bonnieburton46@ymail.com'],
    ARRAY['CN-000063', 'mzsfnan@earthlink.net',    'mzsfinan@earthlink.net']
  ];
  v_row       TEXT[];
  v_cn        TEXT;
  v_old_login TEXT;
  v_new_email TEXT;

  v_investor  UUID;
  v_user      UUID;
  v_name      TEXT;
  v_login_now TEXT;
  v_n         INT;
  v_bad       TEXT;
  v_generated BOOLEAN;
  v_changed   INT := 0;
BEGIN
  DROP TABLE IF EXISTS archive.login_email_before_20261218;
  CREATE TABLE archive.login_email_before_20261218 (
    investor_id        TEXT,
    investor_row       UUID,
    user_id            UUID,
    full_name          TEXT,
    old_login_email    TEXT,
    old_profile_email  TEXT,
    old_record_email   TEXT,
    new_email          TEXT,
    archived_at        TIMESTAMPTZ DEFAULT now()
  );

  FOREACH v_row SLICE 1 IN ARRAY v_fix LOOP
    v_cn        := v_row[1];
    v_old_login := LOWER(TRIM(v_row[2]));
    v_new_email := LOWER(TRIM(v_row[3]));

    -- ----------------------------------------------------------
    -- Resolve the investor and their auth account by investor_id.
    -- ----------------------------------------------------------
    SELECT i.id,
           i.user_id,
           TRIM(COALESCE(i.first_name,'') || ' ' || COALESCE(i.last_name,''))
      INTO v_investor, v_user, v_name
      FROM public.investors i
     WHERE i.investor_id = v_cn;

    IF v_investor IS NULL THEN
      RAISE EXCEPTION 'No investor %. Nothing was changed.', v_cn;
    END IF;

    IF v_user IS NULL THEN
      RAISE EXCEPTION '% (%) has no linked account, so there is no login to move. Nothing was changed.',
        v_name, v_cn;
    END IF;

    SELECT LOWER(TRIM(u.email)) INTO v_login_now FROM auth.users u WHERE u.id = v_user;

    IF v_login_now IS NULL THEN
      RAISE EXCEPTION '% (%) points at account %, which does not exist. Nothing was changed.',
        v_name, v_cn, v_user;
    END IF;

    -- Already corrected (a re-run, or fixed by hand): leave it alone.
    IF v_login_now = v_new_email THEN
      RAISE NOTICE '% (%) already signs in as %. Skipped.', v_name, v_cn, v_new_email;
      CONTINUE;
    END IF;

    -- Refuse if the login is not the address that was reviewed.
    IF v_login_now <> v_old_login THEN
      RAISE EXCEPTION '% (%) signs in as %, not the reviewed %. Nothing was changed.',
        v_name, v_cn, v_login_now, v_old_login;
    END IF;

    -- ----------------------------------------------------------
    -- Nobody else may already hold the list address.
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
    -- Archive what is about to be overwritten.
    -- ----------------------------------------------------------
    INSERT INTO archive.login_email_before_20261218
      (investor_id, investor_row, user_id, full_name,
       old_login_email, old_profile_email, old_record_email, new_email)
    SELECT v_cn, v_investor, v_user, v_name,
           (SELECT email FROM auth.users          WHERE id = v_user),
           (SELECT email FROM public.user_profiles WHERE id = v_user),
           (SELECT email FROM public.investors     WHERE id = v_investor),
           v_new_email;

    RAISE NOTICE 'BEFORE  % (%): login %, record %',
      v_name, v_cn, v_login_now,
      (SELECT email FROM public.investors WHERE id = v_investor);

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
      RAISE EXCEPTION 'Rolled back - expected to update 1 account for %, updated %.', v_cn, v_n;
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

    -- The back-office record should already read this; set it so case and
    -- padding are normalised too, and so one address is stored everywhere.
    UPDATE public.investors SET email = v_new_email, updated_at = now()
     WHERE id = v_investor;

    v_changed := v_changed + 1;
    RAISE NOTICE 'AFTER   % (%): login and record are now %. Password unchanged.',
      v_name, v_cn, v_new_email;
  END LOOP;

  -- ----------------------------------------------------------
  -- Read it all back rather than trust the writes.
  -- ----------------------------------------------------------
  SELECT string_agg(msg, E'\n  ') INTO v_bad FROM (
    SELECT format('%s: login is %s, expected %s', a.investor_id, u.email, a.new_email) AS msg
      FROM archive.login_email_before_20261218 a
      JOIN auth.users u ON u.id = a.user_id
     WHERE LOWER(TRIM(u.email)) IS DISTINCT FROM a.new_email
    UNION ALL
    SELECT format('%s: record is %s, expected %s', a.investor_id, i.email, a.new_email)
      FROM archive.login_email_before_20261218 a
      JOIN public.investors i ON i.id = a.investor_row
     WHERE LOWER(TRIM(i.email)) IS DISTINCT FROM a.new_email
    UNION ALL
    SELECT format('%s: profile is %s, expected %s', a.investor_id, p.email, a.new_email)
      FROM archive.login_email_before_20261218 a
      JOIN public.user_profiles p ON p.id = a.user_id
     WHERE LOWER(TRIM(p.email)) IS DISTINCT FROM a.new_email
    UNION ALL
    SELECT format('%s: email_confirmed_at is still null', a.investor_id)
      FROM archive.login_email_before_20261218 a
      JOIN auth.users u ON u.id = a.user_id
     WHERE u.email_confirmed_at IS NULL
    UNION ALL
    SELECT format('%s: a pending email change survived: %s', a.investor_id, u.email_change)
      FROM archive.login_email_before_20261218 a
      JOIN auth.users u ON u.id = a.user_id
     WHERE COALESCE(u.email_change, '') <> ''
    UNION ALL
    -- Nothing may still answer to either mistyped address.
    SELECT format('auth account %s still holds the mistyped %s', u.id, u.email)
      FROM auth.users u
     WHERE LOWER(TRIM(u.email)) IN ('burtonbonnie46@ymail.com', 'mzsfnan@earthlink.net')
    UNION ALL
    SELECT format('investor row %s still holds the mistyped %s', i.investor_id, i.email)
      FROM public.investors i
     WHERE LOWER(TRIM(i.email)) IN ('burtonbonnie46@ymail.com', 'mzsfnan@earthlink.net')
  ) checks;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION E'Rolled back - did not store as instructed:\n  %', v_bad;
  END IF;

  -- Every investor must now sign in with the address their record shows.
  SELECT string_agg(i.investor_id || ' (' || i.email || ' vs ' || u.email || ')', '; ')
    INTO v_bad
    FROM public.investors i
    JOIN auth.users u ON u.id = i.user_id
   WHERE LOWER(TRIM(u.email)) IS DISTINCT FROM LOWER(TRIM(i.email));

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Rolled back - these investors still differ: %', v_bad;
  END IF;

  RAISE NOTICE 'Done. % login(s) corrected; all 57 investors now sign in with the address on their record.',
    v_changed;
END;
$$;
