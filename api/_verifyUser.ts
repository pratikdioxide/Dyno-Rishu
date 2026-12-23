// Shared helper: verify a Supabase access token server-side.
// Returns the user object, or null when the token is missing/forged/expired.

export async function verifySupabaseUser(authHeader: string): Promise<{ id: string } | null> {
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;

  const url =
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    "";
  const anonKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    "";

  if (!url || !anonKey) {
    // Fail closed: without config we cannot verify, so deny.
    console.error("[auth] Supabase URL/anon key not configured — denying request");
    return null;
  }

  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string };
    return user?.id ? { id: user.id } : null;
  } catch {
    return null;
  }
}

export interface VerifiedAdminContext {
  id: string;
  username: string;
  full_name: string;
  isMainAdmin: boolean;
  isSecondAdmin: boolean;
  isAdmin: boolean;
}

export async function getVerifiedAdminContext(
  authHeader: string
): Promise<
  | { ok: true; supabaseUrl: string; serviceRoleKey: string; caller: VerifiedAdminContext }
  | { ok: false; status: number; error: string; fallback?: boolean }
> {
  const verified = await verifySupabaseUser(authHeader);
  if (!verified) {
    return { ok: false, status: 401, error: "Authentication required." };
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      ok: false,
      status: 503,
      fallback: true,
      error: "Server admin key (SUPABASE_SERVICE_ROLE_KEY) is not configured.",
    };
  }

  try {
    const headers = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    };

    const profileRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(verified.id)}&select=id,username,full_name,is_admin&limit=1`,
      { headers, signal: AbortSignal.timeout(8000) }
    );
    if (!profileRes.ok) {
      return { ok: false, status: 502, error: "Could not verify caller role." };
    }
    const rows = (await profileRes.json()) as Array<{
      id: string;
      username: string;
      full_name: string;
      is_admin: boolean;
    }>;
    const profile = rows?.[0];
    if (!profile) {
      return { ok: false, status: 403, error: "Caller profile not found." };
    }

    const isMainAdmin = Boolean(profile.is_admin);
    let isSecondAdmin = false;

    if (!isMainAdmin) {
      const cleanUser = profile.username.toLowerCase();
      // Check if user is banned — banned users lose admin powers immediately
      const banRes = await fetch(
        `${supabaseUrl}/rest/v1/banned_users?is_banned=eq.true&select=banned_user`,
        { headers, signal: AbortSignal.timeout(8000) }
      );
      if (banRes.ok) {
        const bans = (await banRes.json()) as Array<{ banned_user?: string }>;
        const matchKeys = new Set([
          profile.id.toLowerCase(),
          cleanUser,
          (profile.full_name || "").toLowerCase(),
        ]);
        const isBanned = bans.some((b) => matchKeys.has((b.banned_user || "").toLowerCase()));
        if (isBanned) {
          return { ok: false, status: 403, error: "Banned accounts cannot perform admin actions." };
        }
      }

      const roleRes = await fetch(
        `${supabaseUrl}/rest/v1/admin_roles?select=user_name`,
        { headers, signal: AbortSignal.timeout(8000) }
      );
      if (roleRes.ok) {
        const roles = (await roleRes.json()) as Array<{ user_name?: string }>;
        isSecondAdmin = roles.some((r) => (r.user_name || "").toLowerCase() === cleanUser);
      }
    }

    const isAdmin = isMainAdmin || isSecondAdmin;
    if (!isAdmin) {
      return { ok: false, status: 403, error: "Admin permission required." };
    }

    return {
      ok: true,
      supabaseUrl,
      serviceRoleKey,
      caller: {
        id: profile.id,
        username: profile.username,
        full_name: profile.full_name,
        isMainAdmin,
        isSecondAdmin,
        isAdmin,
      },
    };
  } catch (err) {
    console.error("[auth] Admin check failed:", err);
    return { ok: false, status: 500, error: "Failed to verify permissions." };
  }
}

