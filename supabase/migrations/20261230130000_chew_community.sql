-- ============================================================
-- Join the Chew Community: contacts, consent events, channel state
-- ============================================================
--
-- Built to the "Join the Chew Community" blueprint (ChewNetwork.com,
-- prepared for Suraj). Two tables, because the blueprint asks for two
-- different things:
--
--   community_contacts  one row per person: who they are and, for each
--                       channel, where their permission currently stands.
--   consent_events      append-only history: every tick, untick, confirmation
--                       and revocation, with the exact wording shown at the
--                       time. This is the record you produce when a carrier
--                       or a regulator asks why you texted somebody.
--
-- THE STATE IS A SUMMARY; THE EVENTS ARE THE TRUTH. Current state lives on
-- the contact so a send can be filtered cheaply, but it is only ever derived
-- from an event that was written first. consent_events cannot be updated or
-- deleted - a trigger refuses both - so the history cannot be quietly tidied
-- after a complaint.
--
-- EMAIL AND SMS ARE INDEPENDENT, ALWAYS. Four states each:
--   not_opted_in -> never asked for
--   pending      -> they ticked the box, but have not confirmed yet
--   confirmed    -> double opt-in complete; the only state that may be mailed
--   opted_out    -> unsubscribed or replied STOP; suppressed
--
-- Nothing may be sent on 'pending'. The blueprint is explicit: SMS activates
-- only after YES, email only after the confirmation link.
--
-- CONSENT NEVER CROSSES BRANDS. Every event carries brand = 'chew_network'.
-- A See It. Cook It. signup, an investor record or an app registration does
-- not authorise Chew Network marketing, so nothing here infers permission
-- from another product's list.
--
-- RE-REGISTERING DOES NOT UNDO AN OPT-OUT. Somebody who replied STOP stays
-- suppressed even if the form is submitted again with their address; only a
-- fresh, confirmed opt-in moves them back. That is the rule the blueprint
-- sets for imports and re-registration, and it is enforced here rather than
-- left to whoever writes the next import script.
--
-- NOBODY WRITES THESE TABLES DIRECTLY. The form is public, so the public key
-- reaches them only through the SECURITY DEFINER functions at the bottom,
-- which decide exactly what gets written. The contact list itself is never
-- readable by anon.
--
-- ============================================================

-- ------------------------------------------------------------------
-- Channel state
-- ------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'channel_state') THEN
    CREATE TYPE public.channel_state AS ENUM
      ('not_opted_in', 'pending', 'confirmed', 'opted_out');
  END IF;
END
$$;

-- ------------------------------------------------------------------
-- Contacts
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_contacts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  first_name          TEXT NOT NULL,
  last_name           TEXT,
  email               TEXT NOT NULL,
  phone               TEXT,
  phone_country       TEXT,

  -- "What are you hungry for?" Optional, and never implies permission.
  interests           TEXT[] NOT NULL DEFAULT '{}',

  email_state         public.channel_state NOT NULL DEFAULT 'not_opted_in',
  sms_state           public.channel_state NOT NULL DEFAULT 'not_opted_in',

  email_confirm_token TEXT,
  email_confirm_sent_at TIMESTAMPTZ,
  email_confirmed_at  TIMESTAMPTZ,
  email_opted_out_at  TIMESTAMPTZ,

  sms_confirm_sent_at TIMESTAMPTZ,
  sms_confirmed_at    TIMESTAMPTZ,
  sms_opted_out_at    TIMESTAMPTZ,

  terms_accepted_at   TIMESTAMPTZ,
  terms_version       TEXT,

  source              TEXT NOT NULL DEFAULT 'home_community',
  source_url          TEXT,
  campaign_tags       TEXT[] NOT NULL DEFAULT '{}',

  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT cc_email_lowercase CHECK (email = LOWER(TRIM(email))),
  CONSTRAINT cc_email_shape     CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  CONSTRAINT cc_email_length    CHECK (char_length(email) BETWEEN 6 AND 254),
  CONSTRAINT cc_first_name      CHECK (char_length(TRIM(first_name)) BETWEEN 1 AND 80),
  CONSTRAINT cc_last_name       CHECK (last_name IS NULL OR char_length(last_name) <= 80),
  CONSTRAINT cc_phone_e164      CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{6,14}$'),
  -- Texts cannot be pending or confirmed without a number to send them to.
  CONSTRAINT cc_sms_needs_phone CHECK (sms_state IN ('not_opted_in','opted_out') OR phone IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS cc_email_key    ON public.community_contacts (email);
CREATE UNIQUE INDEX IF NOT EXISTS cc_token_key    ON public.community_contacts (email_confirm_token)
  WHERE email_confirm_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS cc_phone_idx           ON public.community_contacts (phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS cc_email_sendable_idx  ON public.community_contacts (email_state) WHERE email_state = 'confirmed';
CREATE INDEX IF NOT EXISTS cc_sms_sendable_idx    ON public.community_contacts (sms_state)   WHERE sms_state   = 'confirmed';
CREATE INDEX IF NOT EXISTS cc_created_idx         ON public.community_contacts (created_at DESC);

-- ------------------------------------------------------------------
-- Consent events: append only
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consent_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id      UUID NOT NULL REFERENCES public.community_contacts(id) ON DELETE CASCADE,

  brand           TEXT NOT NULL DEFAULT 'chew_network',
  channel         TEXT NOT NULL,   -- email | sms | terms
  purpose         TEXT NOT NULL,   -- marketing | terms_acknowledgement
  action          TEXT NOT NULL,   -- offered | granted | confirmed | revoked
  selected        BOOLEAN,         -- the checkbox state exactly as submitted

  wording         TEXT NOT NULL,   -- the disclosure shown at the time
  wording_version TEXT NOT NULL,

  occurred_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  source          TEXT,
  source_url      TEXT,
  campaign_tags   TEXT[] NOT NULL DEFAULT '{}',
  ip              TEXT,
  user_agent      TEXT,
  provider_ref    TEXT,            -- carrier/provider message id, once known

  CONSTRAINT ce_brand   CHECK (brand = 'chew_network'),
  CONSTRAINT ce_channel CHECK (channel IN ('email', 'sms', 'terms')),
  CONSTRAINT ce_action  CHECK (action  IN ('offered', 'granted', 'confirmed', 'revoked')),
  CONSTRAINT ce_purpose CHECK (purpose IN ('marketing', 'terms_acknowledgement'))
);

CREATE INDEX IF NOT EXISTS ce_contact_idx ON public.consent_events (contact_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ce_channel_idx ON public.consent_events (channel, action, occurred_at DESC);

-- The history is evidence. Refuse to rewrite it.
CREATE OR REPLACE FUNCTION public.consent_events_are_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION
    'consent_events is append-only: a consent record cannot be % after the fact.',
    LOWER(TG_OP);
END;
$$;

DROP TRIGGER IF EXISTS consent_events_no_update ON public.consent_events;
CREATE TRIGGER consent_events_no_update
  BEFORE UPDATE OR DELETE ON public.consent_events
  FOR EACH ROW EXECUTE FUNCTION public.consent_events_are_append_only();

-- ------------------------------------------------------------------
-- updated_at, kept by the database rather than trusted from a caller
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.touch_community_contacts()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cc_touch_updated_at ON public.community_contacts;
CREATE TRIGGER cc_touch_updated_at
  BEFORE UPDATE ON public.community_contacts
  FOR EACH ROW EXECUTE FUNCTION public.touch_community_contacts();

-- ------------------------------------------------------------------
-- Row level security: admins only, and nothing for anon
-- ------------------------------------------------------------------
ALTER TABLE public.community_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_events     ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cc_admin_all ON public.community_contacts;
CREATE POLICY cc_admin_all ON public.community_contacts
  FOR ALL TO authenticated
  USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS ce_admin_read ON public.consent_events;
CREATE POLICY ce_admin_read ON public.consent_events
  FOR SELECT TO authenticated
  USING (public.is_admin_user());

REVOKE ALL ON public.community_contacts FROM anon;
REVOKE ALL ON public.consent_events     FROM anon;

COMMENT ON TABLE public.community_contacts IS
  'Chew Community contacts. Written only through community_join()/confirm functions; readable by admins only.';
COMMENT ON TABLE public.consent_events IS
  'Append-only consent history. Cannot be updated or deleted, by anyone.';

-- ------------------------------------------------------------------
-- Joining: the one way in from a public page
-- ------------------------------------------------------------------
--
-- Returns what the caller needs to carry on - whether this address was
-- already known, the token for the confirmation email, and whether a
-- confirmation text is owed - and nothing it does not.
--
-- An existing opted_out channel is NOT reopened by submitting the form. The
-- blueprint forbids overriding suppression on re-registration, so a STOP
-- stands until a fresh confirmation completes.
--
CREATE OR REPLACE FUNCTION public.community_join(
  p_first_name    TEXT,
  p_last_name     TEXT    DEFAULT NULL,
  p_email         TEXT    DEFAULT NULL,
  p_phone         TEXT    DEFAULT NULL,
  p_country       TEXT    DEFAULT NULL,
  p_interests     TEXT[]  DEFAULT '{}',
  p_email_opt_in  BOOLEAN DEFAULT FALSE,
  p_sms_opt_in    BOOLEAN DEFAULT FALSE,
  p_terms_ok      BOOLEAN DEFAULT FALSE,
  p_email_wording TEXT    DEFAULT NULL,
  p_sms_wording   TEXT    DEFAULT NULL,
  p_terms_wording TEXT    DEFAULT NULL,
  p_wording_ver   TEXT    DEFAULT '2026-12-30',
  p_source        TEXT    DEFAULT 'home_community',
  p_source_url    TEXT    DEFAULT NULL,
  p_campaign_tags TEXT[]  DEFAULT '{}',
  p_ip            TEXT    DEFAULT NULL,
  p_user_agent    TEXT    DEFAULT NULL
)
RETURNS TABLE (
  contact_id          UUID,
  already_known       BOOLEAN,
  email_state         TEXT,
  sms_state           TEXT,
  email_confirm_token TEXT,
  send_sms_confirm    BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email   TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_first   TEXT := NULLIF(TRIM(COALESCE(p_first_name, '')), '');
  v_last    TEXT := NULLIF(TRIM(COALESCE(p_last_name, '')), '');
  v_phone   TEXT := NULLIF(TRIM(COALESCE(p_phone, '')), '');
  v_ver     TEXT := COALESCE(NULLIF(TRIM(p_wording_ver), ''), '2026-12-30');
  v_id      UUID;
  v_known   BOOLEAN := FALSE;
  v_es      public.channel_state;
  v_ss      public.channel_state;
  v_token   TEXT;
  v_send_sms BOOLEAN := FALSE;
BEGIN
  IF v_first IS NULL THEN
    RAISE EXCEPTION 'A first name is required.' USING ERRCODE = '22023';
  END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'That is not an email address.' USING ERRCODE = '22023';
  END IF;
  IF v_phone IS NOT NULL AND v_phone !~ '^\+[1-9][0-9]{6,14}$' THEN
    RAISE EXCEPTION 'That mobile number is not in international format.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(p_sms_opt_in, FALSE) AND v_phone IS NULL THEN
    RAISE EXCEPTION 'Texts were asked for without a mobile number.' USING ERRCODE = '22023';
  END IF;

  SELECT c.id, c.email_state, c.sms_state
    INTO v_id, v_es, v_ss
    FROM public.community_contacts c
   WHERE c.email = v_email;

  v_known := v_id IS NOT NULL;

  IF NOT v_known THEN
    -- Aliased and qualified on the way out: this function's RETURNS TABLE
    -- declares email_state and sms_state too, so a bare RETURNING cannot tell
    -- the output name from the column of the same name.
    INSERT INTO public.community_contacts AS c (
      first_name, last_name, email, phone, phone_country, interests,
      source, source_url, campaign_tags)
    VALUES (
      LEFT(v_first, 80), LEFT(v_last, 80), v_email, v_phone,
      NULLIF(UPPER(TRIM(COALESCE(p_country, ''))), ''),
      COALESCE(p_interests, '{}'),
      COALESCE(NULLIF(TRIM(p_source), ''), 'home_community'),
      p_source_url, COALESCE(p_campaign_tags, '{}'))
    RETURNING c.id, c.email_state, c.sms_state INTO v_id, v_es, v_ss;
  ELSE
    UPDATE public.community_contacts SET
      first_name    = LEFT(v_first, 80),
      last_name     = COALESCE(LEFT(v_last, 80), last_name),
      phone         = COALESCE(v_phone, phone),
      phone_country = COALESCE(NULLIF(UPPER(TRIM(COALESCE(p_country,''))), ''), phone_country),
      -- Interests are a union: picking two today does not forget last time's.
      interests     = ARRAY(SELECT DISTINCT UNNEST(interests || COALESCE(p_interests, '{}'))),
      campaign_tags = ARRAY(SELECT DISTINCT UNNEST(campaign_tags || COALESCE(p_campaign_tags, '{}')))
    WHERE id = v_id;
  END IF;

  -- ---------------- terms ----------------
  IF COALESCE(p_terms_ok, FALSE) THEN
    UPDATE public.community_contacts
       SET terms_accepted_at = now(), terms_version = v_ver
     WHERE id = v_id;

    INSERT INTO public.consent_events
      (contact_id, channel, purpose, action, selected, wording, wording_version,
       source, source_url, campaign_tags, ip, user_agent)
    VALUES (v_id, 'terms', 'terms_acknowledgement', 'granted', TRUE,
            COALESCE(p_terms_wording, '(terms acknowledgement)'), v_ver,
            p_source, p_source_url, COALESCE(p_campaign_tags,'{}'),
            LEFT(COALESCE(p_ip,''), 64), LEFT(COALESCE(p_user_agent,''), 400));
  END IF;

  -- ---------------- email ----------------
  -- Every submission is recorded, ticked or not: "they were shown the box and
  -- left it alone" is itself worth being able to prove.
  INSERT INTO public.consent_events
    (contact_id, channel, purpose, action, selected, wording, wording_version,
     source, source_url, campaign_tags, ip, user_agent)
  VALUES (v_id, 'email', 'marketing',
          CASE WHEN COALESCE(p_email_opt_in, FALSE) THEN 'granted' ELSE 'offered' END,
          COALESCE(p_email_opt_in, FALSE),
          COALESCE(p_email_wording, '(email marketing consent)'), v_ver,
          p_source, p_source_url, COALESCE(p_campaign_tags,'{}'),
          LEFT(COALESCE(p_ip,''), 64), LEFT(COALESCE(p_user_agent,''), 400));

  IF COALESCE(p_email_opt_in, FALSE) AND v_es <> 'opted_out' AND v_es <> 'confirmed' THEN
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    UPDATE public.community_contacts
       SET email_state = 'pending',
           email_confirm_token = v_token,
           email_confirm_sent_at = now()
     WHERE id = v_id;
    v_es := 'pending';
  ELSIF COALESCE(p_email_opt_in, FALSE) AND v_es = 'confirmed' THEN
    -- Already confirmed: nothing to do, and no second confirmation email.
    SELECT c.email_confirm_token INTO v_token FROM public.community_contacts c WHERE c.id = v_id;
    v_token := NULL;
  END IF;

  -- ---------------- sms ----------------
  INSERT INTO public.consent_events
    (contact_id, channel, purpose, action, selected, wording, wording_version,
     source, source_url, campaign_tags, ip, user_agent)
  VALUES (v_id, 'sms', 'marketing',
          CASE WHEN COALESCE(p_sms_opt_in, FALSE) THEN 'granted' ELSE 'offered' END,
          COALESCE(p_sms_opt_in, FALSE),
          COALESCE(p_sms_wording, '(sms marketing consent)'), v_ver,
          p_source, p_source_url, COALESCE(p_campaign_tags,'{}'),
          LEFT(COALESCE(p_ip,''), 64), LEFT(COALESCE(p_user_agent,''), 400));

  IF COALESCE(p_sms_opt_in, FALSE) AND v_ss NOT IN ('opted_out', 'confirmed', 'pending') THEN
    UPDATE public.community_contacts
       SET sms_state = 'pending', sms_confirm_sent_at = now()
     WHERE id = v_id;
    v_ss := 'pending';
    v_send_sms := TRUE;
  END IF;

  SELECT c.email_state, c.sms_state INTO v_es, v_ss
    FROM public.community_contacts c WHERE c.id = v_id;

  RETURN QUERY SELECT v_id, v_known, v_es::TEXT, v_ss::TEXT, v_token, v_send_sms;
END;
$$;

-- ------------------------------------------------------------------
-- Email double opt-in: the link in the confirmation message
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.community_confirm_email(p_token TEXT)
RETURNS TABLE (ok BOOLEAN, first_name TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID;
  v_name TEXT;
  v_state public.channel_state;
BEGIN
  SELECT c.id, c.first_name, c.email_state INTO v_id, v_name, v_state
    FROM public.community_contacts c
   WHERE c.email_confirm_token = NULLIF(TRIM(COALESCE(p_token, '')), '');

  IF v_id IS NULL THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT;
    RETURN;
  END IF;

  -- A STOP or unsubscribe outranks a confirmation link clicked afterwards.
  IF v_state = 'opted_out' THEN
    RETURN QUERY SELECT FALSE, v_name;
    RETURN;
  END IF;

  UPDATE public.community_contacts
     SET email_state = 'confirmed',
         email_confirmed_at = COALESCE(email_confirmed_at, now()),
         email_confirm_token = NULL
   WHERE id = v_id;

  INSERT INTO public.consent_events
    (contact_id, channel, purpose, action, selected, wording, wording_version, source)
  VALUES (v_id, 'email', 'marketing', 'confirmed', TRUE,
          'Confirmed by following the link in the confirmation email.',
          '2026-12-30', 'double_opt_in');

  RETURN QUERY SELECT TRUE, v_name;
END;
$$;

-- ------------------------------------------------------------------
-- Inbound SMS keywords: YES confirms, STOP suppresses, HELP is logged
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.community_sms_keyword(
  p_phone TEXT,
  p_keyword TEXT,
  p_provider_ref TEXT DEFAULT NULL
)
RETURNS TABLE (matched BOOLEAN, new_state TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID;
  v_kw TEXT := UPPER(TRIM(COALESCE(p_keyword, '')));
  v_state public.channel_state;
BEGIN
  SELECT c.id, c.sms_state INTO v_id, v_state
    FROM public.community_contacts c
   WHERE c.phone = NULLIF(TRIM(COALESCE(p_phone, '')), '');

  IF v_id IS NULL THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT;
    RETURN;
  END IF;

  IF v_kw = 'YES' THEN
    -- Only a pending consent can be confirmed. YES out of the blue grants nothing.
    IF v_state = 'pending' THEN
      UPDATE public.community_contacts
         SET sms_state = 'confirmed', sms_confirmed_at = COALESCE(sms_confirmed_at, now())
       WHERE id = v_id;
      INSERT INTO public.consent_events
        (contact_id, channel, purpose, action, selected, wording, wording_version, source, provider_ref)
      VALUES (v_id, 'sms', 'marketing', 'confirmed', TRUE,
              'Replied YES to the confirmation text.', '2026-12-30', 'sms_keyword', p_provider_ref);
      v_state := 'confirmed';
    END IF;

  ELSIF v_kw IN ('STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT') THEN
    UPDATE public.community_contacts
       SET sms_state = 'opted_out', sms_opted_out_at = now()
     WHERE id = v_id;
    INSERT INTO public.consent_events
      (contact_id, channel, purpose, action, selected, wording, wording_version, source, provider_ref)
    VALUES (v_id, 'sms', 'marketing', 'revoked', FALSE,
            'Replied ' || v_kw || ' to a text.', '2026-12-30', 'sms_keyword', p_provider_ref);
    v_state := 'opted_out';

  ELSIF v_kw = 'HELP' THEN
    INSERT INTO public.consent_events
      (contact_id, channel, purpose, action, selected, wording, wording_version, source, provider_ref)
    VALUES (v_id, 'sms', 'marketing', 'offered', NULL,
            'Replied HELP; support information sent.', '2026-12-30', 'sms_keyword', p_provider_ref);
  END IF;

  RETURN QUERY SELECT TRUE, v_state::TEXT;
END;
$$;

-- ------------------------------------------------------------------
-- Unsubscribing from email
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.community_unsubscribe_email(p_email TEXT)
RETURNS TABLE (ok BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT c.id INTO v_id FROM public.community_contacts c
   WHERE c.email = LOWER(TRIM(COALESCE(p_email, '')));
  IF v_id IS NULL THEN
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;

  UPDATE public.community_contacts
     SET email_state = 'opted_out', email_opted_out_at = now(), email_confirm_token = NULL
   WHERE id = v_id;

  INSERT INTO public.consent_events
    (contact_id, channel, purpose, action, selected, wording, wording_version, source)
  VALUES (v_id, 'email', 'marketing', 'revoked', FALSE,
          'Unsubscribed from a Chew Network email.', '2026-12-30', 'email_unsubscribe');

  RETURN QUERY SELECT TRUE;
END;
$$;

-- ------------------------------------------------------------------
-- Who may send: the one list a campaign should ever read
-- ------------------------------------------------------------------
CREATE OR REPLACE VIEW public.community_sendable AS
SELECT id, first_name, last_name, email, phone, interests,
       email_state, sms_state
  FROM public.community_contacts
 WHERE email_state = 'confirmed' OR sms_state = 'confirmed';

COMMENT ON VIEW public.community_sendable IS
  'Contacts with at least one CONFIRMED channel. Check the per-channel state before sending on that channel.';

-- ------------------------------------------------------------------
-- Grants: the public may call the join and keyword functions, nothing else
-- ------------------------------------------------------------------
DO $$
DECLARE
  v_join TEXT := 'public.community_join(text,text,text,text,text,text[],boolean,boolean,boolean,text,text,text,text,text,text,text[],text,text)';
BEGIN
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_join);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated', v_join);
END
$$;

REVOKE ALL ON FUNCTION public.community_confirm_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_confirm_email(TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.community_unsubscribe_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.community_unsubscribe_email(TEXT) TO anon, authenticated;

-- Inbound SMS arrives on a provider webhook, which is server-side only.
-- REVOKE FROM PUBLIC is NOT enough here. Supabase ships an
-- ALTER DEFAULT PRIVILEGES rule that grants EXECUTE on every new function in
-- schema public to anon and authenticated *directly* - not via PUBLIC - so a
-- revoke aimed at PUBLIC leaves both still holding it. Name them.
--
-- This matters more than the usual tidiness: the function is SECURITY DEFINER,
-- so it runs past RLS. Anyone holding the publishable anon key could otherwise
-- call it with START for a phone number that is not theirs and grant Chew
-- Network consent to text a stranger - or with STOP, and silently unsubscribe
-- somebody else. Only the SMS provider's webhook, on service_role, may do this.
REVOKE ALL ON FUNCTION public.community_sms_keyword(TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.community_sms_keyword(TEXT, TEXT, TEXT) TO service_role;

-- ------------------------------------------------------------------
-- Prove it, rather than assume it
-- ------------------------------------------------------------------
DO $$
DECLARE
  v_bad TEXT;
  v_join TEXT := 'public.community_join(text,text,text,text,text,text[],boolean,boolean,boolean,text,text,text,text,text,text,text[],text,text)';
BEGIN
  SELECT string_agg(msg, E'\n  ') INTO v_bad FROM (
    SELECT 'community_contacts is missing' AS msg WHERE to_regclass('public.community_contacts') IS NULL
    UNION ALL
    SELECT 'consent_events is missing' WHERE to_regclass('public.consent_events') IS NULL
    UNION ALL
    SELECT 'RLS is off on community_contacts' FROM pg_class
      WHERE oid='public.community_contacts'::regclass AND NOT relrowsecurity
    UNION ALL
    SELECT 'RLS is off on consent_events' FROM pg_class
      WHERE oid='public.consent_events'::regclass AND NOT relrowsecurity
    UNION ALL
    SELECT 'anon must not reach community_contacts: ' || p
      FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p
     WHERE has_table_privilege('anon', 'public.community_contacts', p)
    UNION ALL
    SELECT 'anon must not reach consent_events: ' || p
      FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p
     WHERE has_table_privilege('anon', 'public.consent_events', p)
    UNION ALL
    SELECT 'community_join() is missing' WHERE to_regprocedure(v_join) IS NULL
    UNION ALL
    SELECT 'community_join() must be SECURITY DEFINER'
      FROM pg_proc WHERE proname='community_join' AND NOT prosecdef
    UNION ALL
    SELECT 'anon cannot call community_join()'
     WHERE NOT has_function_privilege('anon', v_join, 'EXECUTE')
    UNION ALL
    SELECT 'anon must NOT call community_sms_keyword()'
     WHERE has_function_privilege('anon', 'public.community_sms_keyword(text,text,text)', 'EXECUTE')
    UNION ALL
    SELECT 'the append-only trigger on consent_events is missing'
     WHERE NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='consent_events_no_update')
  ) checks;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION E'Rolled back - the Chew Community tables are not set up correctly:\n  %', v_bad;
  END IF;

  RAISE NOTICE 'Chew Community ready: contacts + append-only consent events, email and SMS independent, both double opt-in.';
END;
$$;
