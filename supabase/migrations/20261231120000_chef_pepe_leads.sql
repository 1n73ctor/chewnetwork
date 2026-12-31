-- ============================================================
-- Meet Chef Pepe - demo-request leads, and consent that spans both forms
--
-- The capture page collects a lead, not a newsletter subscriber: business
-- type, campaign attribution and a sales status, with three INDEPENDENT
-- marketing permissions (email, SMS, AI voice calls).
--
-- Consent does NOT get a second home. public.consent_events already holds
-- the community form's ledger, and the blueprint asks for one central
-- suppression list: "Never turn an old opt-out into an opt-in by importing
-- a list or resubmitting without fresh affirmative permission." If a lead's
-- consent lived in its own table, a person who replied STOP as a community
-- contact could hand over the same mobile number here and start receiving
-- texts again. So the existing ledger is widened to carry either subject.
-- ============================================================

-- ------------------------------------------------------------------
-- 1. Widen the consent ledger: either a contact OR a lead, plus ai_call
-- ------------------------------------------------------------------
ALTER TABLE public.consent_events
  ALTER COLUMN contact_id DROP NOT NULL;

ALTER TABLE public.consent_events
  ADD COLUMN IF NOT EXISTS lead_id UUID;

-- ai_call is a third channel. It is NOT a flavour of sms: an automated or
-- AI-voice call is governed separately (FCC 24-17, 47 CFR 64.1200), and a
-- person may want texts but not calls.
ALTER TABLE public.consent_events DROP CONSTRAINT IF EXISTS ce_channel;
ALTER TABLE public.consent_events ADD CONSTRAINT ce_channel
  CHECK (channel IN ('email', 'sms', 'terms', 'ai_call'));

ALTER TABLE public.consent_events DROP CONSTRAINT IF EXISTS ce_subject;
ALTER TABLE public.consent_events ADD CONSTRAINT ce_subject
  CHECK (num_nonnulls(contact_id, lead_id) = 1);

-- ------------------------------------------------------------------
-- 2. The leads themselves
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leads (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Short, human-quotable reference for the sales team and the lead alike.
  reference           TEXT UNIQUE NOT NULL,

  full_name           TEXT NOT NULL,
  email               TEXT NOT NULL,
  phone               TEXT,
  phone_country       TEXT,
  business_type       TEXT NOT NULL,

  -- Three independent permissions. Pending, not granted: the blueprint wants
  -- evidence of permission before any outreach, and nothing is verified yet.
  email_state         public.channel_state NOT NULL DEFAULT 'not_opted_in',
  sms_state           public.channel_state NOT NULL DEFAULT 'not_opted_in',
  ai_call_state       public.channel_state NOT NULL DEFAULT 'not_opted_in',

  -- Where the lead came from. Kept on the row, never in an analytics URL.
  source_domain       TEXT,
  landing_url         TEXT,
  referrer            TEXT,
  utm_source          TEXT,
  utm_medium          TEXT,
  utm_campaign        TEXT,
  utm_content         TEXT,
  utm_term            TEXT,
  campaign_id         TEXT,
  form_version        TEXT NOT NULL,

  -- Sales pipeline, per the blueprint's suggested stages.
  status              TEXT NOT NULL DEFAULT 'new',
  assigned_to         TEXT,
  assigned_at         TIMESTAMPTZ,

  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT ld_email_lowercase CHECK (email = LOWER(TRIM(email))),
  CONSTRAINT ld_email_shape     CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  CONSTRAINT ld_email_length    CHECK (char_length(email) BETWEEN 6 AND 254),
  CONSTRAINT ld_full_name       CHECK (char_length(TRIM(full_name)) BETWEEN 1 AND 160),
  CONSTRAINT ld_phone_e164      CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{6,14}$'),
  CONSTRAINT ld_business_type   CHECK (business_type IN
    ('restaurant_cafe','food_truck','creator_influencer','fitness_meal_prep',
     'chef_catering','home_cook_beginner','other')),
  CONSTRAINT ld_status          CHECK (status IN
    ('new','assigned','demo_scheduled','contacted','proposal','closed_won','closed_lost')),
  -- Neither texts nor calls can be promised without a number to use.
  CONSTRAINT ld_sms_needs_phone CHECK (sms_state IN ('not_opted_in','opted_out') OR phone IS NOT NULL),
  CONSTRAINT ld_call_needs_phone CHECK (ai_call_state IN ('not_opted_in','opted_out') OR phone IS NOT NULL)
);

-- One lead per email address: a second enquiry updates the same record and
-- adds to its consent history rather than forking the person in two.
CREATE UNIQUE INDEX IF NOT EXISTS leads_email_key ON public.leads (email);
CREATE INDEX IF NOT EXISTS leads_status_idx  ON public.leads (status, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_phone_idx   ON public.leads (phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_created_idx ON public.leads (created_at DESC);

ALTER TABLE public.consent_events
  DROP CONSTRAINT IF EXISTS consent_events_lead_id_fkey;
ALTER TABLE public.consent_events
  ADD CONSTRAINT consent_events_lead_id_fkey
  FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS ce_lead_idx ON public.consent_events (lead_id, occurred_at DESC);

COMMENT ON TABLE public.leads IS
  'Chef Pepe demo requests. Consent lives in consent_events, not here: these columns are the current state, that table is the evidence.';

-- ------------------------------------------------------------------
-- 3. Lock the table down, exactly as community_contacts is
-- ------------------------------------------------------------------
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS leads_admin_read  ON public.leads;
DROP POLICY IF EXISTS leads_admin_write ON public.leads;

CREATE POLICY leads_admin_read ON public.leads
  FOR SELECT USING (public.is_admin_user());
CREATE POLICY leads_admin_write ON public.leads
  FOR ALL USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());

-- The publishable key must not be able to read the sales pipeline.
REVOKE ALL ON public.leads FROM anon;

-- ------------------------------------------------------------------
-- 4. The central suppression check
--
-- Asked of BOTH ledgers, by email and by phone. A STOP sent as a community
-- contact suppresses the same number reached through the lead form, and the
-- other way round. This is the rule the blueprint states outright.
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_suppressed(
  p_channel TEXT,
  p_email   TEXT DEFAULT NULL,
  p_phone   TEXT DEFAULT NULL
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    -- opted out as a community contact
    SELECT 1 FROM public.community_contacts c
     WHERE ((p_email IS NOT NULL AND c.email = LOWER(TRIM(p_email)))
         OR (p_phone IS NOT NULL AND c.phone = p_phone))
       AND ((p_channel = 'email' AND c.email_state = 'opted_out')
         OR (p_channel IN ('sms','ai_call') AND c.sms_state = 'opted_out'))
    UNION ALL
    -- opted out as a lead
    --
    -- Consent is granted per channel; revocation is NOT read that narrowly.
    -- Someone who replies STOP to a text has asked this caller to stop, and
    -- the FCC's revocation rules treat that as covering robocalls and
    -- robotexts alike unless the person says otherwise. So a STOP on either
    -- phone channel suppresses both. Email sits under a different regime
    -- (CAN-SPAM) and stays independent.
    SELECT 1 FROM public.leads l
     WHERE ((p_email IS NOT NULL AND l.email = LOWER(TRIM(p_email)))
         OR (p_phone IS NOT NULL AND l.phone = p_phone))
       AND ((p_channel = 'email' AND l.email_state = 'opted_out')
         OR (p_channel IN ('sms', 'ai_call')
             AND (l.sms_state = 'opted_out' OR l.ai_call_state = 'opted_out')))
  );
$$;

COMMENT ON FUNCTION public.is_suppressed(TEXT, TEXT, TEXT) IS
  'True when this address or number has revoked the channel on EITHER form. Revoking one phone channel suppresses both: someone who said stop texting did not thereby invite a robocall, and the reverse holds too.';

-- ------------------------------------------------------------------
-- 5. submit_lead() - the only way in from the page
--
-- Returns the reference to quote back, and which permissions were actually
-- taken, so the page can tell the truth about what happens next instead of
-- assuming every ticked box became a permission.
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_lead(
  p_full_name      TEXT,
  p_email          TEXT,
  p_phone          TEXT,
  p_country        TEXT,
  p_business_type  TEXT,
  p_email_opt_in   BOOLEAN,
  p_sms_opt_in     BOOLEAN,
  p_ai_call_opt_in BOOLEAN,
  p_email_wording  TEXT,
  p_sms_wording    TEXT,
  p_call_wording   TEXT,
  p_wording_ver    TEXT,
  p_form_version   TEXT,
  p_source_domain  TEXT,
  p_landing_url    TEXT,
  p_referrer       TEXT,
  p_utm_source     TEXT,
  p_utm_medium     TEXT,
  p_utm_campaign   TEXT,
  p_utm_content    TEXT,
  p_utm_term       TEXT,
  p_campaign_id    TEXT,
  p_ip             TEXT,
  p_user_agent     TEXT
) RETURNS TABLE (
  lead_id        UUID,
  lead_reference TEXT,
  email_state    public.channel_state,
  sms_state      public.channel_state,
  ai_call_state  public.channel_state,
  returning_lead BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(p_email));
  v_phone TEXT := NULLIF(TRIM(COALESCE(p_phone, '')), '');
  v_id    UUID;
  v_ref   TEXT;
  v_known BOOLEAN := FALSE;
  v_es    public.channel_state;
  v_ss    public.channel_state;
  v_cs    public.channel_state;
  v_want_email BOOLEAN := COALESCE(p_email_opt_in, FALSE);
  v_want_sms   BOOLEAN := COALESCE(p_sms_opt_in, FALSE);
  v_want_call  BOOLEAN := COALESCE(p_ai_call_opt_in, FALSE);
BEGIN
  IF v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'An email address is required.';
  END IF;
  IF COALESCE(TRIM(p_full_name), '') = '' THEN
    RAISE EXCEPTION 'A name is required.';
  END IF;
  IF COALESCE(TRIM(p_business_type), '') = '' THEN
    RAISE EXCEPTION 'A business type is required.';
  END IF;
  -- A permission that needs a number cannot be granted without one.
  IF (v_want_sms OR v_want_call) AND v_phone IS NULL THEN
    RAISE EXCEPTION 'A mobile number is required for text or call permission.';
  END IF;

  -- A previous opt-out is never undone by a new form. The blueprint is
  -- explicit, and this is the line a resubmission would otherwise cross.
  IF v_want_email AND public.is_suppressed('email', v_email, NULL) THEN
    v_want_email := FALSE;
  END IF;
  IF v_want_sms AND public.is_suppressed('sms', v_email, v_phone) THEN
    v_want_sms := FALSE;
  END IF;
  IF v_want_call AND public.is_suppressed('ai_call', v_email, v_phone) THEN
    v_want_call := FALSE;
  END IF;

  SELECT l.id, l.reference, l.email_state, l.sms_state, l.ai_call_state
    INTO v_id, v_ref, v_es, v_ss, v_cs
    FROM public.leads l WHERE l.email = v_email;

  IF v_id IS NULL THEN
    -- Reference avoids I, L, O, 0 and 1: these get read aloud and typed back.
    LOOP
      v_ref := 'CP-' || (
        SELECT string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',
                                 (random() * 30)::int + 1, 1), '')
          FROM generate_series(1, 6));
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.leads WHERE reference = v_ref);
    END LOOP;

    INSERT INTO public.leads AS l (
      reference, full_name, email, phone, phone_country, business_type,
      source_domain, landing_url, referrer,
      utm_source, utm_medium, utm_campaign, utm_content, utm_term,
      campaign_id, form_version)
    VALUES (
      v_ref, TRIM(p_full_name), v_email, v_phone, p_country, p_business_type,
      p_source_domain, p_landing_url, p_referrer,
      p_utm_source, p_utm_medium, p_utm_campaign, p_utm_content, p_utm_term,
      p_campaign_id, p_form_version)
    RETURNING l.id, l.email_state, l.sms_state, l.ai_call_state
      INTO v_id, v_es, v_ss, v_cs;
  ELSE
    v_known := TRUE;
    UPDATE public.leads AS l
       SET full_name     = TRIM(p_full_name),
           phone         = COALESCE(v_phone, l.phone),
           phone_country = COALESCE(p_country, l.phone_country),
           business_type = p_business_type,
           -- Attribution is kept from the FIRST touch; a later form does not
           -- rewrite which ad actually found this person.
           updated_at    = now()
     WHERE l.id = v_id;
  END IF;

  -- --------------------------------------------------------------
  -- Consent evidence. Every box is recorded, ticked or not: proving
  -- somebody DECLINED is as important as proving they agreed.
  -- --------------------------------------------------------------
  INSERT INTO public.consent_events
    (lead_id, channel, purpose, action, selected, wording, wording_version,
     source, source_url, ip, user_agent)
  VALUES
    (v_id, 'email', 'marketing', CASE WHEN v_want_email THEN 'granted' ELSE 'offered' END,
     COALESCE(p_email_opt_in, FALSE), p_email_wording, p_wording_ver,
     'chef_pepe_capture', p_landing_url, p_ip, p_user_agent),
    (v_id, 'sms', 'marketing', CASE WHEN v_want_sms THEN 'granted' ELSE 'offered' END,
     COALESCE(p_sms_opt_in, FALSE), p_sms_wording, p_wording_ver,
     'chef_pepe_capture', p_landing_url, p_ip, p_user_agent),
    (v_id, 'ai_call', 'marketing', CASE WHEN v_want_call THEN 'granted' ELSE 'offered' END,
     COALESCE(p_ai_call_opt_in, FALSE), p_call_wording, p_wording_ver,
     'chef_pepe_capture', p_landing_url, p_ip, p_user_agent);

  -- --------------------------------------------------------------
  -- Move the per-channel state. Only ever FORWARD from not_opted_in.
  -- opted_out stays opted_out; confirmed is not demoted by a new form.
  -- --------------------------------------------------------------
  IF v_want_email AND v_es = 'not_opted_in' THEN
    UPDATE public.leads SET email_state = 'pending', updated_at = now() WHERE id = v_id;
    v_es := 'pending';
  END IF;

  IF v_want_sms AND v_ss = 'not_opted_in' THEN
    UPDATE public.leads SET sms_state = 'pending', updated_at = now() WHERE id = v_id;
    v_ss := 'pending';
  END IF;

  IF v_want_call AND v_cs = 'not_opted_in' THEN
    UPDATE public.leads SET ai_call_state = 'pending', updated_at = now() WHERE id = v_id;
    v_cs := 'pending';
  END IF;

  RETURN QUERY SELECT v_id, v_ref, v_es, v_ss, v_cs, v_known;
END;
$$;

-- ------------------------------------------------------------------
-- 6. Revoking, from any channel
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lead_revoke(
  p_channel      TEXT,
  p_email        TEXT DEFAULT NULL,
  p_phone        TEXT DEFAULT NULL,
  p_provider_ref TEXT DEFAULT NULL
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF p_channel NOT IN ('email', 'sms', 'ai_call') THEN
    RAISE EXCEPTION 'Unknown channel: %', p_channel;
  END IF;

  SELECT id INTO v_id FROM public.leads
   WHERE (p_email IS NOT NULL AND email = LOWER(TRIM(p_email)))
      OR (p_phone IS NOT NULL AND phone = p_phone)
   LIMIT 1;

  IF v_id IS NULL THEN
    RETURN FALSE;        -- nothing to revoke; not an error
  END IF;

  IF p_channel = 'email' THEN
    UPDATE public.leads SET email_state = 'opted_out', updated_at = now() WHERE id = v_id;

    INSERT INTO public.consent_events
      (lead_id, channel, purpose, action, selected, wording, wording_version,
       source, provider_ref)
    VALUES
      (v_id, 'email', 'marketing', 'revoked', FALSE,
       'Revoked by the recipient.', 'n/a', 'revocation', p_provider_ref);
  ELSE
    -- Revoking either phone channel closes BOTH, and writes it to the row
    -- rather than leaving it for is_suppressed() to infer. An export, an
    -- admin screen or a provider integration reads these columns directly;
    -- if the state said 'pending' while the person had said stop, every one
    -- of those readers would have to remember to ask separately, and one
    -- day one of them would not.
    UPDATE public.leads
       SET sms_state     = 'opted_out',
           ai_call_state = 'opted_out',
           updated_at    = now()
     WHERE id = v_id;

    INSERT INTO public.consent_events
      (lead_id, channel, purpose, action, selected, wording, wording_version,
       source, provider_ref)
    SELECT v_id, ch, 'marketing', 'revoked', FALSE,
           CASE WHEN ch = p_channel
                THEN 'Revoked by the recipient.'
                ELSE 'Closed with the ' || p_channel || ' revocation: a revocation covers calls and texts alike.'
           END,
           'n/a', 'revocation', p_provider_ref
      FROM unnest(ARRAY['sms', 'ai_call']) AS ch;
  END IF;

  RETURN TRUE;
END;
$$;

-- ------------------------------------------------------------------
-- 7. Who may call what
-- ------------------------------------------------------------------
-- The page submits through this one, so anon needs it.
REVOKE ALL ON FUNCTION public.submit_lead(
  TEXT,TEXT,TEXT,TEXT,TEXT,BOOLEAN,BOOLEAN,BOOLEAN,TEXT,TEXT,TEXT,TEXT,TEXT,
  TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_lead(
  TEXT,TEXT,TEXT,TEXT,TEXT,BOOLEAN,BOOLEAN,BOOLEAN,TEXT,TEXT,TEXT,TEXT,TEXT,
  TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT) TO anon, authenticated;

-- Revocation arrives from a provider webhook on service_role. Supabase grants
-- EXECUTE on new public functions to anon and authenticated DIRECTLY by default
-- privilege, so revoking from PUBLIC alone would leave both still holding it -
-- and these are SECURITY DEFINER, so they run past RLS. Name them.
REVOKE ALL ON FUNCTION public.lead_revoke(TEXT,TEXT,TEXT,TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_revoke(TEXT,TEXT,TEXT,TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.is_suppressed(TEXT,TEXT,TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_suppressed(TEXT,TEXT,TEXT) TO service_role;

-- ------------------------------------------------------------------
-- 8. Prove it, rather than assume it
-- ------------------------------------------------------------------
DO $$
DECLARE
  v_bad    TEXT;
  v_submit TEXT := 'public.submit_lead(text,text,text,text,text,boolean,boolean,boolean,'
                || 'text,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text)';
BEGIN
  SELECT string_agg(msg, E'\n  ') INTO v_bad FROM (
    SELECT 'leads table is missing' AS msg WHERE to_regclass('public.leads') IS NULL
    UNION ALL
    SELECT 'RLS is off on leads' FROM pg_class
      WHERE oid = 'public.leads'::regclass AND NOT relrowsecurity
    UNION ALL
    SELECT 'anon must not reach leads: ' || p
      FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p
     WHERE has_table_privilege('anon', 'public.leads', p)
    UNION ALL
    SELECT 'submit_lead() is missing' WHERE to_regprocedure(v_submit) IS NULL
    UNION ALL
    SELECT 'submit_lead() must be SECURITY DEFINER'
      FROM pg_proc WHERE proname = 'submit_lead' AND NOT prosecdef
    UNION ALL
    SELECT 'anon cannot call submit_lead()'
     WHERE NOT has_function_privilege('anon', v_submit, 'EXECUTE')
    UNION ALL
    SELECT 'anon must NOT call lead_revoke()'
     WHERE has_function_privilege('anon', 'public.lead_revoke(text,text,text,text)', 'EXECUTE')
    UNION ALL
    SELECT 'authenticated must NOT call lead_revoke()'
     WHERE has_function_privilege('authenticated', 'public.lead_revoke(text,text,text,text)', 'EXECUTE')
    UNION ALL
    SELECT 'anon must NOT call is_suppressed()'
     WHERE has_function_privilege('anon', 'public.is_suppressed(text,text,text)', 'EXECUTE')
    UNION ALL
    SELECT 'consent_events must accept ai_call'
     WHERE NOT EXISTS (
       SELECT 1 FROM pg_constraint
        WHERE conname = 'ce_channel'
          AND pg_get_constraintdef(oid) LIKE '%ai_call%')
    UNION ALL
    SELECT 'consent_events must take exactly one subject'
     WHERE NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ce_subject')
    UNION ALL
    SELECT 'the append-only trigger on consent_events is gone'
     WHERE NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'consent_events_no_update')
  ) checks;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION E'Rolled back - the Chef Pepe lead tables are not set up correctly:\n  %', v_bad;
  END IF;

  RAISE NOTICE 'Chef Pepe leads ready: three independent permissions, one shared suppression list, consent still append-only.';
END;
$$;
