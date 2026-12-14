-- Ensure mute_status and banned_users tables, unique constraints, RLS policies, and Realtime publication are properly configured

CREATE TABLE IF NOT EXISTS public.mute_status (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  muted_user text NOT NULL,
  muted_by text NOT NULL,
  is_muted boolean DEFAULT true NOT NULL,
  muted_at timestamptz DEFAULT now() NOT NULL,
  unmuted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.banned_users (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  banned_user text NOT NULL,
  banned_by text NOT NULL,
  is_banned boolean DEFAULT true NOT NULL,
  reason text,
  banned_at timestamptz DEFAULT now() NOT NULL,
  unbanned_at timestamptz
);

-- Normalize any existing duplicate rows before ensuring unique constraints
DELETE FROM public.mute_status a
USING public.mute_status b
WHERE a.ctid < b.ctid AND lower(a.muted_user) = lower(b.muted_user);

UPDATE public.mute_status SET muted_user = lower(muted_user) WHERE muted_user <> lower(muted_user);

DELETE FROM public.banned_users a
USING public.banned_users b
WHERE a.ctid < b.ctid AND lower(a.banned_user) = lower(b.banned_user);

UPDATE public.banned_users SET banned_user = lower(banned_user) WHERE banned_user <> lower(banned_user);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mute_status_muted_user_key'
  ) THEN
    ALTER TABLE public.mute_status ADD CONSTRAINT mute_status_muted_user_key UNIQUE (muted_user);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'banned_users_banned_user_key'
  ) THEN
    ALTER TABLE public.banned_users ADD CONSTRAINT banned_users_banned_user_key UNIQUE (banned_user);
  END IF;
END $$;

ALTER TABLE public.mute_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banned_users ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.mute_status REPLICA IDENTITY FULL;
ALTER TABLE public.banned_users REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.mute_status;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.banned_users;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- Clean admin-only write policies + authenticated read policies
DROP POLICY IF EXISTS "Auth read mute" ON public.mute_status;
CREATE POLICY "Auth read mute" ON public.mute_status FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admin insert mute" ON public.mute_status;
CREATE POLICY "Admin insert mute" ON public.mute_status FOR INSERT TO authenticated WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin update mute" ON public.mute_status;
CREATE POLICY "Admin update mute" ON public.mute_status FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin delete mute" ON public.mute_status;
CREATE POLICY "Admin delete mute" ON public.mute_status FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Auth read banned" ON public.banned_users;
CREATE POLICY "Auth read banned" ON public.banned_users FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admin write banned ins" ON public.banned_users;
CREATE POLICY "Admin write banned ins" ON public.banned_users FOR INSERT TO authenticated WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write banned upd" ON public.banned_users;
CREATE POLICY "Admin write banned upd" ON public.banned_users FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write banned del" ON public.banned_users;
CREATE POLICY "Admin write banned del" ON public.banned_users FOR DELETE TO authenticated USING (public.is_admin());
