// Vercel Serverless Function — POST /api/admin-reset-password
// Allows the Main Admin or any Second Admin (Co-Admin) to change a user's
// password directly without requiring their current password.
// Main Admin remains invisible and untouchable to Second Admins.

import { getVerifiedAdminContext } from "./_verifyUser.js";

export const config = { runtime: "nodejs" };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ResetPasswordBody {
  targetUserId?: unknown;
  newPassword?: unknown;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const authHeader = String(req.headers?.authorization || "");
  const ctx = await getVerifiedAdminContext(authHeader);

  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }

  let body: ResetPasswordBody;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body ?? {});
  } catch {
    res.status(400).json({ error: "Invalid JSON body." });
    return;
  }

  const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!UUID_REGEX.test(targetUserId)) {
    res.status(400).json({ error: "Valid targetUserId is required." });
    return;
  }

  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: "Password must be between 6 and 128 characters." });
    return;
  }

  const { supabaseUrl, serviceRoleKey, caller } = ctx;
  const headers = {
    "Content-Type": "application/json",
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };

  try {
    // Verify target exists and enforce Main Admin protection / ghost boundary
    const targetRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(targetUserId)}&select=id,username,is_admin&limit=1`,
      { headers, signal: AbortSignal.timeout(8000) }
    );
    if (!targetRes.ok) {
      res.status(502).json({ error: "Could not look up target user." });
      return;
    }

    const targetRows = (await targetRes.json()) as Array<{
      id: string;
      username: string;
      is_admin: boolean;
    }>;
    const target = targetRows?.[0];

    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    // Main Admin is hidden and protected from all Second Admins
    if (target.is_admin && !caller.isMainAdmin) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    // Update user password via Supabase Auth Admin API (no current password needed)
    const updateRes = await fetch(
      `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(target.id)}`,
      {
        method: "PUT",
        headers,
        body: JSON.stringify({ password: newPassword }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!updateRes.ok) {
      const errJson = (await updateRes.json().catch(() => ({}))) as {
        msg?: string;
        message?: string;
        error_description?: string;
      };
      const rawMsg = errJson.msg || errJson.message || errJson.error_description || "";
      console.error("[api/admin-reset-password] Auth update failed:", updateRes.status, rawMsg);
      res.status(400).json({ error: rawMsg || "Could not update user password." });
      return;
    }

    res.status(200).json({ ok: true, targetUserId: target.id });
  } catch (err) {
    console.error("[api/admin-reset-password] Failed:", err);
    res.status(500).json({ error: "Failed to reset password. Please try again." });
  }
}
