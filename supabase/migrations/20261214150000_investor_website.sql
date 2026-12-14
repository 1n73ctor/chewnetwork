-- ============================================================
-- Investor website: the address of the site built for them
-- ============================================================
--
-- The STATUS of an investor's site already exists as
-- public.investors.creator_website_status (free text, e.g. 'IN DEVELOPMENT'),
-- managed from the Creator Programs screen and shown on Build With Chew.
-- What has never existed is the address itself, so only that is added here.
-- A second status column would have let the two disagree.
--
-- NULL is meaningful: it means no site yet. Most investors will have none,
-- and the dashboard says so plainly rather than showing a dead link.
--
-- HOW TO UNDO
--
--   ALTER TABLE public.investors DROP COLUMN IF EXISTS website_url;
-- ============================================================

ALTER TABLE public.investors
  ADD COLUMN IF NOT EXISTS website_url TEXT;

-- Only http(s) may ever be stored. This column is rendered straight into an
-- href, so without this an address beginning javascript: would become a
-- working script link on an investor's dashboard, placed there by whoever
-- could edit the field. The check also rejects the empty string, so "cleared"
-- is always NULL and the "no site yet" state has exactly one representation.
ALTER TABLE public.investors
  DROP CONSTRAINT IF EXISTS investors_website_url_is_http;
ALTER TABLE public.investors
  ADD CONSTRAINT investors_website_url_is_http
  CHECK (website_url IS NULL OR website_url ~* '^https?://[^\s/$.?#].[^\s]*$');

COMMENT ON COLUMN public.investors.website_url IS
  'Public address of the investor''s own site. NULL means none yet. Must be http(s); rendered as a link in the portal.';

DO $$
DECLARE
  bad INT;
BEGIN
  SELECT COUNT(*) INTO bad
  FROM public.investors
  WHERE website_url IS NOT NULL
    AND website_url !~* '^https?://[^\s/$.?#].[^\s]*$';
  IF bad > 0 THEN
    RAISE EXCEPTION 'investor website: % row(s) hold an address that is not http(s)', bad;
  END IF;

  RAISE NOTICE 'investor website: column ready; % investor(s) currently have a site',
    (SELECT COUNT(*) FROM public.investors WHERE website_url IS NOT NULL);
END;
$$;
