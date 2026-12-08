// `npm run dev`
//
// With a database configured (DATABASE_URL in the environment or .env), this
// is plain `next dev`.
//
// Without one, it runs the store fully on this computer, with nothing to set up:
//   - a private PostgreSQL server in .local/db (downloaded once into .local/pg)
//   - uploads saved in ./storage/uploads
//   - the store loaded and an owner account created on first run
// Use `npm run dev -- --local` to force local mode even when .env has a database.
// `npm run admin:reset` (this script with --reset-admin) gives the owner a new
// temporary password, against the local database or the configured one.

import { execSync, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const LOCAL = path.join(ROOT, ".local");
const PG_PKG = "embedded-postgres@17.12.0-beta.19";
const WANTED_PORT = Number(process.env.PORT) || 3000;
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

function envFileValue(name: string): string | undefined {
  for (const file of [".env.local", ".env"]) {
    const p = path.join(ROOT, file);
    if (!existsSync(p)) continue;
    const m = new RegExp(`^\\s*${name}\\s*=\\s*["']?([^"'\\r\\n]*)`, "m").exec(readFileSync(p, "utf8"));
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return undefined;
}

function run(cmd: string, args: string[], env: NodeJS.ProcessEnv): ChildProcess {
  return spawn(cmd, args, { stdio: "inherit", env, shell: process.platform === "win32" });
}

function runStep(cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    run(cmd, args, env).on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`))));
  });
}

function freePort(start: number): Promise<number> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(freePort(start + 1)));
    // No host: checks every interface, the way Next and Postgres listen.
    srv.listen(start, () => srv.close(() => resolve(start)));
  });
}

type Secrets = { authSecret: string; encryptionKey: string; adminPassword: string; dbPort?: number };

function secrets(): Secrets {
  const file = path.join(LOCAL, "secrets.json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Secrets;
  const s: Secrets = {
    authSecret: randomBytes(48).toString("base64"),
    encryptionKey: randomBytes(32).toString("base64"),
    adminPassword: randomBytes(9).toString("base64url"),
  };
  writeFileSync(file, JSON.stringify(s, null, 2));
  return s;
}

type EmbeddedPostgresCtor = new (o: Record<string, unknown>) => {
  initialise(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  createDatabase(name: string): Promise<void>;
};

async function loadEmbeddedPostgres(): Promise<EmbeddedPostgresCtor> {
  const entry = path.join(LOCAL, "pg", "node_modules", "embedded-postgres", "dist", "index.js");
  if (!existsSync(entry)) {
    console.log("\n▸ First local run: downloading a private PostgreSQL server into .local/pg (one time, ~100 MB)…\n");
    mkdirSync(path.join(LOCAL, "pg"), { recursive: true });
    writeFileSync(path.join(LOCAL, "pg", "package.json"), JSON.stringify({ name: "local-postgres", private: true }));
    execSync(`npm install --no-audit --no-fund --loglevel=error ${PG_PKG}`, { cwd: path.join(LOCAL, "pg"), stdio: "inherit" });
  }
  return (await import(pathToFileURL(entry).href)).default as EmbeddedPostgresCtor;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Postgres leaves .local/db/postmaster.pid while running. If its process is
 * still shutting down, wait; if it's still running, another copy of this app
 * is using the database; if it's gone, the lock is stale and safe to remove.
 */
async function clearStaleLock(dataDir: string) {
  const lock = path.join(dataDir, "postmaster.pid");
  if (!existsSync(lock)) return;
  const pid = Number(readFileSync(lock, "utf8").split("\n")[0]);
  for (let i = 0; i < 30 && pid && alive(pid); i++) await sleep(500);
  if (pid && alive(pid)) {
    throw new Error("The local database is already in use — is another `npm run dev` (or admin:reset) running for this store? Stop it and try again.");
  }
  rmSync(lock, { force: true });
}

async function startLocalDatabase(s: Secrets) {
  const EmbeddedPostgres = await loadEmbeddedPostgres();
  const dataDir = path.join(LOCAL, "db");
  const port = await freePort(s.dbPort ?? 54329);
  const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: "postgres", password: "postgres", port, persistent: true, onLog: () => {} });
  if (!existsSync(path.join(dataDir, "PG_VERSION"))) await pg.initialise();
  await clearStaleLock(dataDir);
  await pg.start();
  // Right after start-up the server may still refuse connections briefly.
  for (let i = 0; ; i++) {
    try {
      await pg.createDatabase("store");
      break;
    } catch (e) {
      if (/already exists/i.test(String((e as Error).message))) break; // second and later runs
      if (i >= 10) throw e;
      await sleep(500);
    }
  }
  return { pg, url: `postgresql://postgres:postgres@127.0.0.1:${port}/store` };
}

/** The owner email from the export's seeder, for the start-up message. */
function seededAdminEmail(): string | null {
  try {
    return (JSON.parse(readFileSync(path.join(ROOT, "store-export", "admin.json"), "utf8")) as { email?: string }).email ?? null;
  } catch {
    return null;
  }
}

async function main() {
  const forceLocal = process.argv.includes("--local");
  const resetAdmin = process.argv.includes("--reset-admin");
  const extra = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const hasDatabase = !!(process.env.DATABASE_URL || envFileValue("DATABASE_URL"));
  if (resetAdmin && hasDatabase && !forceLocal) {
    run(npx, ["tsx", "--conditions=react-server", "scripts/reset-admin.ts", ...extra], process.env).on("exit", (c) => process.exit(c ?? 0));
    return;
  }
  // Like `next dev`: if the port is taken (another app, or a crashed run), use the next free one.
  const PORT = await freePort(WANTED_PORT);
  if (PORT !== WANTED_PORT) console.log(`▸ Port ${WANTED_PORT} is in use — using ${PORT} instead.`);
  if (!resetAdmin && !forceLocal && hasDatabase) {
    run(npx, ["next", "dev", "--turbopack", "-p", String(PORT)], process.env).on("exit", (c) => process.exit(c ?? 0));
    return;
  }

  mkdirSync(LOCAL, { recursive: true });
  const s = secrets();
  if (!resetAdmin) console.log("▸ No database configured — running everything locally.");
  const { pg, url } = await startLocalDatabase(s);

  const appUrl = `http://localhost:${PORT}`;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: url,
    DIRECT_URL: url,
    STORAGE_DRIVER: "local",
    NEXT_PUBLIC_APP_URL: appUrl,
    AUTH_SECRET: process.env.AUTH_SECRET || s.authSecret,
    APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY || s.encryptionKey,
  };
  // Exports from before admin seeding have no admin.json: fall back to a local password.
  const seeded = seededAdminEmail();
  if (!seeded && !(env.ADMIN_EMAIL && env.ADMIN_PASSWORD)) {
    env.ADMIN_EMAIL = "owner@example.com";
    env.ADMIN_PASSWORD = s.adminPassword;
  }

  let next: ChildProcess | null = null;
  let stopping = false;
  const stop = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    next?.kill("SIGINT");
    await pg.stop().catch(() => undefined);
    process.exit(code);
  };
  process.on("SIGINT", () => void stop(0));
  process.on("SIGTERM", () => void stop(0));

  try {
    await runStep(npx, ["prisma", "migrate", "deploy"], env);
    if (resetAdmin) {
      await runStep(npx, ["tsx", "--conditions=react-server", "scripts/reset-admin.ts", ...extra], env);
      return stop(0);
    }
    await runStep(npx, ["tsx", "--conditions=react-server", "scripts/setup-store.ts"], env);
  } catch (e) {
    console.error(`\n✖ ${(e as Error).message}`);
    return stop(1);
  }

  const signIn = env.ADMIN_PASSWORD
    ? `${env.ADMIN_EMAIL}  /  ${env.ADMIN_PASSWORD}`
    : `${seeded}  /  the temporary password shown when you exported
│              (you'll choose a new one; forgot it? npm run admin:reset)`;

  console.log(`
┌──────────────────────────────────────────────────────────────
│  Your store is running locally
│
│  Store:      ${appUrl}
│  Dashboard:  ${appUrl}/login
│  Sign in:    ${signIn}
│
│  Database:   .local/db     Uploads: storage/uploads
│  Delete .local/ and storage/ to start over.
└──────────────────────────────────────────────────────────────
`);
  next = run(npx, ["next", "dev", "--turbopack", "-p", String(PORT)], env);
  next.on("exit", (code) => void stop(code ?? 0));
}

main().catch((e) => {
  console.error(`\n✖ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
