-- Dyno Multi-User Global Chat Migration
-- 1. User profiles table (username, full_name, email, avatar_url, is_admin)
-- 2. First signed-up user automatically becomes the sole admin (atomic advisory lock)
-- 3. Username-or-email login email resolution RPC
-- 4. Multi-user RLS policies + avatars storage bucket

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  avatar_url text,
  is_admin boolean DEFAULT false NOT NULL,
  signup_order bigint GENERATED ALWAYS AS IDENTITY,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_idx
  ON public.profiles (lower(username));

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_idx
  ON public.profiles (lower(email));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Keep realtime enabled on profiles so name/avatar updates propagate live
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- Current display name resolves from profiles first, falling back to email prefix
CREATE OR REPLACE FUNCTION public.current_display_name() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path TO 'public', 'auth'
AS $$
  SELECT COALESCE(
    (SELECT username FROM public.profiles WHERE id = auth.uid()),
    (SELECT CASE
      WHEN email IS NULL THEN NULL
      ELSE lower(split_part(email, '@', 1))
    END FROM auth.users WHERE id = auth.uid())
  );
$$;

-- Only the 1st signed-up user (profiles.is_admin = true) is admin
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_admin = true
  );
$$;

-- Resolve username OR email -> email for sign-in (safe SECURITY DEFINER helper)
CREATE OR REPLACE FUNCTION public.resolve_login_email(p_identifier text) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $$
DECLARE
  cleaned text := lower(trim(coalesce(p_identifier, '')));
  found_email text;
BEGIN
  IF cleaned = '' THEN
    RETURN NULL;
  END IF;

  IF position('@' in cleaned) > 0 THEN
    RETURN cleaned;
  END IF;

  SELECT email INTO found_email
  FROM public.profiles
  WHERE lower(username) = cleaned
  LIMIT 1;

  RETURN found_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_login_email(text) TO anon, authenticated;

-- Automatically create profile on auth.users signup; 1st user ONLY becomes admin
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public', 'auth'
AS $$
DECLARE
  existing_count bigint;
  is_first_user boolean;
  raw_username text;
  clean_username text;
  display_full_name text;
BEGIN
  -- Serialize concurrent first-user checks so only 1 user can ever claim admin
  PERFORM pg_advisory_xact_lock(8842101);

  SELECT count(*) INTO existing_count FROM public.profiles;
  is_first_user := (existing_count = 0);

  raw_username := coalesce(
    nullif(trim(NEW.raw_user_meta_data ->> 'username'), ''),
    split_part(coalesce(NEW.email, NEW.id::text), '@', 1)
  );
  clean_username := lower(regexp_replace(raw_username, '[^a-zA-Z0-9_]', '', 'g'));
  IF length(clean_username) < 3 THEN
    clean_username := 'user_' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = clean_username) THEN
    clean_username := substr(clean_username, 1, 18) || '_' || substr(replace(NEW.id::text, '-', ''), 1, 4);
  END IF;

  display_full_name := coalesce(
    nullif(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    clean_username
  );

  INSERT INTO public.profiles (id, username, full_name, email, avatar_url, is_admin)
  VALUES (
    NEW.id,
    clean_username,
    display_full_name,
    lower(coalesce(NEW.email, '')),
    nullif(trim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
    is_first_user
  )
  ON CONFLICT (id) DO NOTHING;

  IF is_first_user THEN
    INSERT INTO public.admin_roles (user_name, granted_by)
    VALUES (clean_username, 'system')
    ON CONFLICT (user_name) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Keep profiles.email in sync when auth.users.email is confirmed/changed
CREATE OR REPLACE FUNCTION public.handle_user_email_updated() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public', 'auth'
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email AND NEW.email IS NOT NULL THEN
    UPDATE public.profiles
    SET email = lower(NEW.email), updated_at = now()
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_email_updated();

-- RLS Policies for profiles (prevent privilege escalation of is_admin)
DROP POLICY IF EXISTS "Authenticated users can read profiles" ON public.profiles;
CREATE POLICY "Authenticated users can read profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert own non-admin profile" ON public.profiles;
CREATE POLICY "Users can insert own non-admin profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND is_admin = false);

DROP POLICY IF EXISTS "Users can update own profile safely" ON public.profiles;
CREATE POLICY "Users can update own profile safely"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND is_admin = (SELECT p.is_admin FROM public.profiles p WHERE p.id = auth.uid())
  );

-- Remove overly permissive legacy message deletion policy if present
DROP POLICY IF EXISTS "Anyone can delete messages" ON public.messages;

-- Ensure storage buckets exist for avatars, chat images, and chat files
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', true),
  ('chat-images', 'chat-images', true),
  ('chat-files', 'chat-files', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for avatars
DROP POLICY IF EXISTS "Public read avatars" ON storage.objects;
CREATE POLICY "Public read avatars"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users upload own avatar" ON storage.objects;
CREATE POLICY "Users upload own avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users update own avatar" ON storage.objects;
CREATE POLICY "Users update own avatar"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users delete own avatar" ON storage.objects;
CREATE POLICY "Users delete own avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
