-- Second Admin (Co-Admin) role support & main-admin-only role management
-- 1. Main admin (profiles.is_admin = true) remains the sole founder / ghost admin.
-- 2. Users granted a row in public.admin_roles become Second Admins (Co-Admins):
--    they pass public.is_admin() for moderation/cleanup RLS, while main admin
--    remains invisible and exclusively controls admin_roles.

-- Normalize any existing admin_roles usernames to lowercase before adding unique index
DELETE FROM public.admin_roles a
USING public.admin_roles b
WHERE a.ctid < b.ctid AND lower(a.user_name) = lower(b.user_name);

UPDATE public.admin_roles
SET user_name = lower(user_name)
WHERE user_name <> lower(user_name);

CREATE UNIQUE INDEX IF NOT EXISTS admin_roles_user_name_lower_idx
  ON public.admin_roles (lower(user_name));

-- Strictly checks whether caller is the Main Admin (1st signed-up user)
CREATE OR REPLACE FUNCTION public.is_main_admin() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_admin = true
  );
$$;

-- Checks whether caller is Main Admin OR a Second Admin (in admin_roles)
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $$
  SELECT
    public.is_main_admin()
    OR EXISTS(
      SELECT 1 FROM public.admin_roles
      WHERE lower(user_name) = lower(public.current_display_name())
    );
$$;

-- Only Main Admin can grant, update, or revoke Second Admin roles
DROP POLICY IF EXISTS "Admin insert admin_roles" ON public.admin_roles;
CREATE POLICY "Admin insert admin_roles"
  ON public.admin_roles FOR INSERT TO authenticated
  WITH CHECK (public.is_main_admin());

DROP POLICY IF EXISTS "Admin update admin_roles" ON public.admin_roles;
CREATE POLICY "Admin update admin_roles"
  ON public.admin_roles FOR UPDATE TO authenticated
  USING (public.is_main_admin())
  WITH CHECK (public.is_main_admin());

DROP POLICY IF EXISTS "Admin delete admin_roles" ON public.admin_roles;
CREATE POLICY "Admin delete admin_roles"
  ON public.admin_roles FOR DELETE TO authenticated
  USING (public.is_main_admin());

-- Keep admin_roles.user_name in sync if a Co-Admin renames their username
CREATE OR REPLACE FUNCTION public.handle_profile_username_updated() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public'
AS $$
BEGIN
  IF lower(NEW.username) IS DISTINCT FROM lower(OLD.username) THEN
    UPDATE public.admin_roles
    SET user_name = lower(NEW.username)
    WHERE lower(user_name) = lower(OLD.username);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_profile_username_updated ON public.profiles;
CREATE TRIGGER on_profile_username_updated
  AFTER UPDATE OF username ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_profile_username_updated();

-- Enable live realtime updates when Main Admin promotes or demotes a user
ALTER TABLE public.admin_roles REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_roles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;
