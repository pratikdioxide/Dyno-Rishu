// Vercel Serverless Function — GET / HEAD /api/ping
// UptimeRobot keep-alive endpoint for Supabase.
// Inserts 1 row via public.record_keepalive_ping; the DB trigger automatically
// deletes older rows so ONLY the 10 most recent pings stay in keepalive_pings.
//
// Env vars:
//   VITE_SUPABASE_URL (or SUPABASE_URL)
//   VITE_SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY)
//   PING_SECRET (optional — if set, callers must pass ?token=<PING_SECRET> or x-ping-secret header)

import crypto from "node:crypto";

export const config = { runtime: "nodejs" };

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  // Optional secret guard when PING_SECRET is configured on Vercel
  const expectedSecret = process.env.PING_SECRET?.trim();
  if (expectedSecret) {
    const queryToken = typeof req.query?.token === "string" ? req.query.token : "";
    const headerToken = typeof req.headers?.["x-ping-secret"] === "string" ? req.headers["x-ping-secret"] : "";
    const provided = queryToken || headerToken;
    if (!provided || !timingSafeMatch(provided, expectedSecret)) {
      if (req.method === "HEAD") {
        res.status(401).end();
      } else {
        res.status(401).json({ ok: false, error: "Unauthorized" });
      }
      return;
    }
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!supabaseUrl || !supabaseKey) {
    if (req.method === "HEAD") {
      res.status(503).end();
    } else {
      res.status(503).json({ ok: false, error: "Supabase environment variables not configured" });
    }
    return;
  }

  const rawSource = typeof req.query?.source === "string" ? req.query.source : "uptimerobot";
  const safeSource = rawSource.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 40) || "uptimerobot";

  try {
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/record_keepalive_ping`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({ p_source: safeSource }),
      signal: AbortSignal.timeout(8000),
    });

    if (!rpcRes.ok) {
      const detail = await rpcRes.text().catch(() => "");
      console.error("[api/ping] Supabase RPC failed:", rpcRes.status, detail.slice(0, 200));
      if (req.method === "HEAD") {
        res.status(503).end();
      } else {
        res.status(503).json({
          ok: false,
          error: "Supabase ping failed — ensure migration 20260816000000_keepalive_pings.sql has been applied",
        });
      }
      return;
    }

    const result = (await rpcRes.json().catch(() => ({}))) as {
      id?: number;
      pinged_at?: string;
      rows_kept?: number;
      source?: string;
    };

    if (req.method === "HEAD") {
      res.status(200).end();
      return;
    }

    res.status(200).json({
      ok: true,
      status: "alive",
      id: result.id ?? null,
      source: result.source ?? safeSource,
      pinged_at: result.pinged_at ?? new Date().toISOString(),
      rows_kept: result.rows_kept ?? null,
    });
  } catch (err) {
    console.error("[api/ping] Error reaching Supabase:", err);
    if (req.method === "HEAD") {
      res.status(503).end();
    } else {
      res.status(503).json({ ok: false, error: "Failed to reach Supabase" });
    }
  }
}
