import { createClient } from '@supabase/supabase-js';

/**
 * A Supabase client holding the service role key.
 *
 * THIS BYPASSES ROW LEVEL SECURITY ENTIRELY. It may only ever be constructed
 * in server-side code - a route handler or a server component. The key must
 * never appear in a NEXT_PUBLIC_* variable, because anything so named is
 * compiled into the browser bundle and would hand every visitor full read and
 * write access to every investor record.
 *
 * Returns null rather than throwing when the key is absent, so a deployment
 * without it degrades to a clear "not configured" response instead of a crash.
 */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
