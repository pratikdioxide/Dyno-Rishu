// Vercel Serverless Function — POST /api/admin-role
// Grants or revokes Second Admin (Co-Admin) privileges in public.admin_roles.
// Exclusively callable by the Main Admin (profiles.is_admin === true).

import { getVerifiedAdminContext } from "./_verifyUser.js";

export const config = { runtime: "nodejs" };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface AdminRoleBody {
  targetUserId?: unknown;
  makeAdmin?: unknown;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const authHeader = String(req.headers?.authorization || "");
  const ctx = await getVerifiedAdminContext(authHeader);

  if (!ctx.ok) {
    if (ctx.fallback) {
      res.status(200).json({ ok: false, fallback: true, error: ctx.error });
      return;
    }
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }

  if (!ctx.caller.isMainAdmin) {
    res.status(403).json({ error: "Only the main admin can manage admin roles." });
    return;
  }

  let body: AdminRoleBody;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body ?? {});
  } catch {
    res.status(400).json({ error: "Invalid JSON body." });
    return;
  }

  const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
  const makeAdmin = typeof body.makeAdmin === "boolean" ? body.makeAdmin : null;

  if (!UUID_REGEX.test(targetUserId) || makeAdmin === null) {
    res.status(400).json({ error: "Valid targetUserId and makeAdmin boolean are required." });
    return;
  }

  if (targetUserId === ctx.caller.id) {
    res.status(400).json({ error: "Cannot change your own founder role." });
    return;
  }

  const { supabaseUrl, serviceRoleKey } = ctx;
  const headers = {
    "Content-Type": "application/json",
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };

  try {
    const targetRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(targetUserId)}&select=id,username,full_name,is_admin&limit=1`,
      { headers, signal: AbortSignal.timeout(8000) }
    );
    if (!targetRes.ok) {
      res.status(502).json({ error: "Could not look up target user." });
      return;
    }
    const targetRows = (await targetRes.json()) as Array<{
      id: string;
      username: string;
      full_name: string;
      is_admin: boolean;
    }>;
    const target = targetRows?.[0];
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if (target.is_admin) {
      res.status(400).json({ error: "Cannot modify the main admin role." });
      return;
    }

    const cleanUsername = target.username.toLowerCase();

    if (makeAdmin) {
      // Remove any stale mixed-case duplicate first, then upsert cleanly
      await fetch(
        `${supabaseUrl}/rest/v1/admin_roles?user_name=ilike.${encodeURIComponent(cleanUsername)}`,
        { method: "DELETE", headers, signal: AbortSignal.timeout(8000) }
      );
      const insRes = await fetch(`${supabaseUrl}/rest/v1/admin_roles`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=minimal" },
        body: JSON.stringify({
          user_name: cleanUsername,
          granted_by: ctx.caller.username.toLowerCase(),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!insRes.ok) {
        const errBody = await insRes.text().catch(() => "");
        console.error("[api/admin-role] Insert failed:", insRes.status, errBody);
        res.status(500).json({ error: "Failed to grant second admin role." });
        return;
      }
    } else {
      const delRes = await fetch(
        `${supabaseUrl}/rest/v1/admin_roles?user_name=ilike.${encodeURIComponent(cleanUsername)}`,
        { method: "DELETE", headers, signal: AbortSignal.timeout(8000) }
      );
      if (!delRes.ok) {
        const errBody = await delRes.text().catch(() => "");
        console.error("[api/admin-role] Delete failed:", delRes.status, errBody);
        res.status(500).json({ error: "Failed to revoke second admin role." });
        return;
      }
    }

    res.status(200).json({
      ok: true,
      targetUserId: target.id,
      username: cleanUsername,
      isSecondAdmin: makeAdmin,
    });
  } catch (err) {
    console.error("[api/admin-role] Failed:", err);
    res.status(500).json({ error: "Failed to update admin role." });
  }
}
