#!/usr/bin/env node
// Automatic Supabase SQL migration runner executed during Vercel builds (`npm run build`).
// Requires DATABASE_URL (or SUPABASE_DB_URL) — use Supabase's Session Pooler URI (port 5432).
// If DATABASE_URL is not set, exits cleanly (0) so local/preview builds are never blocked.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const MIGRATIONS_DIR = path.join(ROOT_DIR, "supabase", "migrations");
const BASE_SCHEMA_PATH = path.join(ROOT_DIR, "supabase", "schema.sql");

// Legacy migrations predating Dyno are already reflected in existing DBs / schema.sql
const DYNO_MIGRATION_START = "20260815000000";

function sanitizeSchemaDump(rawSql) {
  return rawSql
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("\\restrict ") || trimmed.startsWith("\\unrestrict ")) return false;
      if (trimmed === "CREATE SCHEMA public;") return false;
      if (trimmed.startsWith("COMMENT ON SCHEMA public ")) return false;
      if (trimmed === "SELECT pg_catalog.set_config('search_path', '', false);") return false;
      return true;
    })
    .join("\n");
}

async function run() {
  const connectionString = (process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "").trim();

  if (!connectionString) {
    console.log(
      "[migrate] DATABASE_URL not set — skipping automatic Supabase migrations. Add DATABASE_URL (Supabase Session Pooler URI) in Vercel Environment Variables to auto-deploy migrations."
    );
    return;
  }

  if (!fs.existsSync(MIGRATIONS_DIR)) {
    console.log("[migrate] No supabase/migrations directory found — skipping.");
    return;
  }

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  await client.connect();
  console.log("[migrate] Connected to Supabase PostgreSQL.");

  try {
    // 1. Ensure migration tracking table exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS public._dyno_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const allFiles = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    // 2. Bootstrap base schema on a brand-new empty Supabase project
    const { rows: msgCheck } = await client.query(`SELECT to_regclass('public.messages') AS tbl`);
    const hasMessagesTable = Boolean(msgCheck[0]?.tbl);

    if (!hasMessagesTable && fs.existsSync(BASE_SCHEMA_PATH)) {
      console.log("[migrate] Fresh database detected — applying base supabase/schema.sql...");
      const baseSql = sanitizeSchemaDump(fs.readFileSync(BASE_SCHEMA_PATH, "utf8"));
      await client.query("BEGIN");
      try {
        await client.query(baseSql);
        await client.query("COMMIT");
        console.log("[migrate] Base schema applied.");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    // 3. Load already-applied migration filenames
    const { rows: appliedRows } = await client.query(`SELECT filename FROM public._dyno_migrations`);
    const applied = new Set(appliedRows.map((r) => r.filename));

    // On first run against an existing DB (or freshly loaded schema.sql), mark pre-Dyno legacy
    // files as baseline so non-idempotent historical policies do not fail on re-run.
    if (applied.size === 0) {
      for (const file of allFiles) {
        if (file < DYNO_MIGRATION_START) {
          await client.query(
            `INSERT INTO public._dyno_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING`,
            [file]
          );
          applied.add(file);
        }
      }
    }

    // 4. Execute each pending migration inside a transaction
    let appliedCount = 0;
    for (const file of allFiles) {
      if (applied.has(file)) continue;

      const fullPath = path.join(MIGRATIONS_DIR, file);
      const sql = fs.readFileSync(fullPath, "utf8").trim();
      if (!sql) {
        await client.query(
          `INSERT INTO public._dyno_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING`,
          [file]
        );
        continue;
      }

      console.log(`[migrate] Applying ${file}...`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO public._dyno_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING`,
          [file]
        );
        await client.query("COMMIT");
        appliedCount++;
        console.log(`[migrate] Applied ${file}.`);
      } catch (err) {
        await client.query("ROLLBACK");
        console.error(`[migrate] Failed applying ${file}:`, err instanceof Error ? err.message : err);
        throw err;
      }
    }

    if (appliedCount === 0) {
      console.log("[migrate] Database is already up to date.");
    } else {
      console.log(`[migrate] Successfully applied ${appliedCount} migration(s).`);
    }
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error("[migrate] Migration runner exited with error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
