import fs from "node:fs";
import path from "node:path";

/** Runs one SQL statement inside the current transaction. */
export type Q = <T = any>(text: string, params?: unknown[]) => Promise<T[]>;

interface Driver {
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

async function pgliteDriver(dataDir?: string): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;
  return {
    tx: (fn) =>
      db.transaction(async (tx) => fn(async (text, params) => (await tx.query(text, params as any[])).rows as any[])) as Promise<any>,
    exec: async (sql) => {
      await db.exec(sql);
    },
    close: () => db.close(),
  };
}

async function postgresDriver(url: string): Promise<Driver> {
  const postgres = (await import("postgres")).default;
  // prepare:false is required by Supabase's transaction pooler.
  const sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
  return {
    tx: (fn) => sql.begin((tx) => fn((text, params) => tx.unsafe(text, (params ?? []) as any[]) as any)) as Promise<any>,
    exec: async (text) => {
      await sql.unsafe(text);
    },
    close: () => sql.end(),
  };
}

export async function migrate(d: Driver) {
  await d.exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const done = new Set((await d.tx((q) => q<{ name: string }>("select name from schema_migrations"))).map((r) => r.name));
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    await d.exec(fs.readFileSync(path.join(dir, file), "utf8"));
    await d.tx((q) => q("insert into schema_migrations (name) values ($1)", [file]));
  }
}

const g = globalThis as unknown as { __hissaDb?: Promise<Driver> };

export function isEmbeddedDb() {
  return !process.env.DATABASE_URL || process.env.HISSA_DB === "memory";
}

export function getDriver(): Promise<Driver> {
  if (!g.__hissaDb) {
    g.__hissaDb = (async () => {
      if (process.env.HISSA_DB === "memory") {
        const d = await pgliteDriver();
        await migrate(d);
        return d;
      }
      if (process.env.DATABASE_URL) return postgresDriver(process.env.DATABASE_URL);
      // Local dev: embedded Postgres on disk, migrated automatically.
      const d = await pgliteDriver(path.join(process.cwd(), ".data", "pglite"));
      await migrate(d);
      // First run: load the demo teachers so every screen has realistic data.
      if ((await d.tx((q) => q("select 1 from teachers limit 1"))).length === 0) {
        const { seedDemo } = await import("../seed");
        await d.tx((q) => seedDemo(q));
      }
      return d;
    })();
  }
  return g.__hissaDb;
}

export async function closeDb() {
  if (g.__hissaDb) await (await g.__hissaDb).close();
  g.__hissaDb = undefined;
}

/**
 * Run queries as one teacher. Row Level Security is enforced by Postgres:
 * even a query with no WHERE clause only ever sees this teacher's rows.
 */
export async function asTeacher<T>(teacherId: string, fn: (q: Q) => Promise<T>): Promise<T> {
  const d = await getDriver();
  return d.tx(async (q) => {
    await q("select set_config('app.teacher_id', $1, true)", [teacherId]);
    await q("set local role app_teacher");
    return fn(q);
  });
}

/**
 * Privileged access (bypasses RLS). Only for: login/OTP, the public booking page,
 * the student confirm/cancel link, the reminder cron and the admin panel.
 */
export async function asService<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const d = await getDriver();
  return d.tx(fn);
}
