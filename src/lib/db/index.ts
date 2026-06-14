import { env } from "@/env";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Postgres connection pool.
 *
 * Local dev: connects to docker-compose Postgres on localhost:5432.
 * Production (Supabase): point DATABASE_URL at the connection-pooled URL
 *   (port 6543), set max=1 to avoid exhausting connections in serverless.
 *
 * Why node-postgres over @neondatabase/serverless?
 *   - Works with any Postgres host (Supabase, Neon, RDS, self-hosted)
 *   - One driver for dev (Docker) and prod
 *   - Keeps the door open to row-level security policies later
 */
const isProduction = env.NODE_ENV === "production";

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: isProduction ? 1 : 10, // 1 for serverless safety, 10 locally
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// Surface connection errors instead of silently swallowing them.
pool.on("error", (err) => {
  console.error("[db] unexpected pool error", err);
});

export const db = drizzle(pool, { schema, casing: "snake_case" });

export type Database = typeof db;
export { schema };
