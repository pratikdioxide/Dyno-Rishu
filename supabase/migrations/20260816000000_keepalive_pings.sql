-- ─── Dyno Keep-Alive Pings (Top 10 Retention) ────────────────────────────────
-- Stores periodic health-check pings (e.g. from UptimeRobot via /api/ping)
-- to keep a Supabase project active. An AFTER INSERT trigger automatically
-- deletes older rows so ONLY the 10 most recent pings stay in the table.

CREATE TABLE IF NOT EXISTS public.keepalive_pings (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'uptimerobot',
  pinged_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_keepalive_pings_pinged_at_id
  ON public.keepalive_pings (pinged_at DESC, id DESC);

-- Lock down direct table writes; all writes flow through the controlled RPC.
ALTER TABLE public.keepalive_pings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "keepalive_pings_admin_select" ON public.keepalive_pings;
CREATE POLICY "keepalive_pings_admin_select"
  ON public.keepalive_pings
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

-- Automatically trim older rows whenever a new ping is inserted (keeps top 10 only)
CREATE OR REPLACE FUNCTION public.trim_keepalive_pings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.keepalive_pings
  WHERE id NOT IN (
    SELECT id
    FROM public.keepalive_pings
    ORDER BY pinged_at DESC, id DESC
    LIMIT 10
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_trim_keepalive_pings ON public.keepalive_pings;
CREATE TRIGGER trg_trim_keepalive_pings
  AFTER INSERT ON public.keepalive_pings
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.trim_keepalive_pings();

-- Safe RPC called by /api/ping to insert 1 ping and return the live row count (<= 10)
CREATE OR REPLACE FUNCTION public.record_keepalive_ping(p_source TEXT DEFAULT 'uptimerobot')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_source TEXT;
  v_id BIGINT;
  v_pinged_at TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  v_source := COALESCE(NULLIF(LEFT(regexp_replace(COALESCE(p_source, ''), '[^a-zA-Z0-9._-]', '', 'g'), 40), ''), 'uptimerobot');

  INSERT INTO public.keepalive_pings (source)
  VALUES (v_source)
  RETURNING id, pinged_at INTO v_id, v_pinged_at;

  SELECT COUNT(*)::INTEGER INTO v_count FROM public.keepalive_pings;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_id,
    'source', v_source,
    'pinged_at', v_pinged_at,
    'rows_kept', v_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_keepalive_ping(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_keepalive_ping(TEXT) TO anon, authenticated, service_role;
