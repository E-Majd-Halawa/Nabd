#!/usr/bin/env node
// One-command integration runner:
//   create throwaway DB -> migrations -> seed -> app on a free port ->
//   test/smoke.mjs (if present) + test/integration/*.mjs sequentially -> cleanup.
// Cleanup (kill children, drop DB) always runs, including on failure and SIGINT/SIGTERM.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import path from 'node:path';
import net from 'node:net';
import fs from 'node:fs';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { DataSource } = require('typeorm');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_URL =
  process.env.TEST_DB_ADMIN_URL || 'postgres://nabd:nabd@localhost:55432/postgres';
const DB_NAME = 'nabd_test_' + crypto.randomBytes(6).toString('hex');
const TEST_URL = (() => {
  const url = new URL(ADMIN_URL);
  url.pathname = '/' + DB_NAME;
  return url.toString();
})();
// Pin the clinic timezone for every child (app, seed, test files) so the suite is
// deterministic. test/helpers.mjs computes dates in Asia/Baghdad; a developer .env
// with a different CLINIC_TZ would otherwise make the app interpret dates differently.
const TEST_CLINIC_TZ = 'Asia/Baghdad';

const apps = [];
let dbCreated = false;
let cleanedUp = false;
let shuttingDown = false;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const quoteIdent = (name) => '"' + name.replace(/"/g, '""') + '"';

async function withAdmin(fn) {
  const client = new Client({ connectionString: ADMIN_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function createDb() {
  await withAdmin((client) => client.query(`CREATE DATABASE ${quoteIdent(DB_NAME)}`));
  dbCreated = true;
}

// Self-healing: drop leftover nabd_test_* databases from a previous crashed run
// (only those with no active connections, so a concurrent runner is not disturbed).
async function cleanupStaleTestDbs() {
  const stale = await withAdmin(async (client) => {
    const res = await client.query(
      `SELECT d.datname FROM pg_database d
       WHERE d.datname LIKE 'nabd_test_%'
         AND d.datname <> $1
         AND NOT EXISTS (
               SELECT 1 FROM pg_stat_activity a WHERE a.datname = d.datname
             )`,
      [DB_NAME],
    );
    return res.rows.map((r) => r.datname);
  });

  for (const name of stale) {
    try {
      await withAdmin((client) =>
        client.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)} WITH (FORCE)`),
      );
      console.log(`[test] cleaned up stale database ${name}`);
    } catch (error) {
      console.warn(`[test] could not drop stale ${name}: ${error.message}`);
    }
  }
}

async function dropDb() {
  await withAdmin((client) =>
    client.query(`DROP DATABASE IF EXISTS ${quoteIdent(DB_NAME)} WITH (FORCE)`),
  );
}

function loadMigrations() {
  const dir = path.join(ROOT, 'dist', 'migrations');
  if (!fs.existsSync(dir)) {
    throw new Error('dist/migrations is missing; run `npm run build` first');
  }
  const files = fs
    .readdirSync(dir)
    .filter((file) => /^\d+-.+\.js$/.test(file))
    .sort();

  return files.map((file) => {
    const mod = require(path.join(dir, file));
    const klass = Object.values(mod).find(
      (value) =>
        typeof value === 'function' &&
        value.prototype &&
        typeof value.prototype.up === 'function',
    );
    if (!klass) throw new Error(`no migration class found in ${file}`);
    return klass;
  });
}

async function migrate() {
  const ds = new DataSource({
    type: 'postgres',
    url: TEST_URL,
    migrations: loadMigrations(),
    logging: false,
  });
  await ds.initialize();
  try {
    // The scaffold's Init migration uses uuid_generate_v4(); the extension is not
    // created by any migration (the dev DB had it installed manually). Fresh test
    // databases need it before migrations run.
    await ds.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
    await ds.runMigrations();
  } finally {
    await ds.destroy();
  }
}

function runChild(command, args, env, label) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: 'inherit',
      windowsHide: true,
    });
    child.on('error', (error) => {
      console.error(`[${label}] spawn failed:`, error.message);
      resolve(1);
    });
    child.on('exit', (code, signal) => {
      resolve(code ?? (signal ? 1 : 1));
    });
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function startApp(extraEnv = {}) {
  const port = await freePort();
  const env = {
    ...process.env,
    DATABASE_URL: TEST_URL,
    PORT: String(port),
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SEED_DEMO: '1',
    CLINIC_TZ: TEST_CLINIC_TZ,
    // High limits for the main instance so the suites exercise real concurrency.
    THROTTLE_GLOBAL_LIMIT: '100000',
    THROTTLE_LOGIN_LIMIT: '100000',
    THROTTLE_PUBLIC_BOOK_LIMIT: '100000',
    THROTTLE_REFRESH_LIMIT: '100000',
    ...extraEnv,
  };

  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const logs = [];
  const collect = (chunk) => {
    logs.push(chunk.toString());
    if (logs.length > 300) logs.shift();
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  const app = { child, logs, port, base: `http://127.0.0.1:${port}` };
  apps.push(app);
  return app;
}

async function waitForReady(app, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (app.child.exitCode !== null || app.child.signalCode) {
      throw new Error(
        `app exited before ready (code=${app.child.exitCode}, signal=${app.child.signalCode})\n` +
          app.logs.join(''),
      );
    }
    try {
      const res = await fetch(app.base + '/api/health');
      // /api/health is served by Step 7 and must return 200.
      if (res.status === 200) return;
    } catch {
      // not listening yet
    }
    await delay(200);
  }
  throw new Error(
    `app did not become ready in ${timeoutMs}ms\n` + app.logs.join(''),
  );
}

async function stopApp(app) {
  const child = app.child;
  if (!child || child.exitCode !== null || child.signalCode) return;

  try {
    child.kill();
  } catch {
    // already gone
  }

  const exited = await Promise.race([
    once(child, 'exit').then(() => true),
    delay(5000).then(() => false),
  ]);
  if (!exited) {
    try {
      child.kill('SIGKILL');
    } catch {
      // already gone
    }
    await Promise.race([once(child, 'exit'), delay(2000)]);
  }
}

async function cleanup() {
  if (cleanedUp) return;
  cleanedUp = true;

  for (const app of apps.reverse()) {
    try {
      await stopApp(app);
    } catch (error) {
      console.error('[cleanup] failed to stop app:', error.message);
    }
  }

  if (dbCreated) {
    try {
      await dropDb();
      console.log(`[test] dropped database ${DB_NAME}`);
    } catch (error) {
      console.error(`[test] FAILED to drop database ${DB_NAME}:`, error.message);
      process.exitCode = 1;
    }
  }
}

function runTestFile(file, extraEnv) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: TEST_URL, ...extraEnv, NODE_ENV: 'test', CLINIC_TZ: TEST_CLINIC_TZ },
      stdio: 'inherit',
      windowsHide: true,
    });
    child.on('error', (error) => {
      console.error('[test] spawn failed:', error.message);
      resolve(1);
    });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 1)));
  });
}

async function onSignal(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[test] ${signal} received; cleaning up...`);
  try {
    await cleanup();
  } catch (error) {
    console.error('[cleanup]', error);
  }
  process.exit(130);
}

process.on('SIGINT', () => void onSignal('SIGINT'));
process.on('SIGTERM', () => void onSignal('SIGTERM'));
process.on('SIGHUP', () => void onSignal('SIGHUP'));
process.on('exit', () => {
  if (dbCreated && !cleanedUp) {
    // Synchronous best-effort drop if process exits unexpectedly
    try {
      const { execSync } = require('node:child_process');
      execSync(
        `node -e "const {Client}=require('pg');(async()=>{const c=new Client({connectionString:'${ADMIN_URL}'});await c.connect();await c.query('DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)');await c.end();})()"`,
        { stdio: 'ignore', timeout: 3000 },
      );
    } catch {}
  }
});

async function main() {
  console.log(`[test] admin url: ${ADMIN_URL.replace(/\/\/[^@]*@/, '//***@')}`);
  await cleanupStaleTestDbs();
  console.log(`[test] creating database ${DB_NAME}`);
  await createDb();

  await migrate();
  console.log('[test] migrations applied');

  const seedCode = await runChild(
    process.execPath,
    ['dist/seed/run-seed.js'],
    { DATABASE_URL: TEST_URL, SEED_DEMO: '1', SEED_DEMO_CATALOG: 'true', NODE_ENV: 'test', CLINIC_TZ: TEST_CLINIC_TZ },
    'seed',
  );
  if (seedCode !== 0) throw new Error(`seed failed with exit code ${seedCode}`);
  console.log('[test] seed complete');

  const mainApp = await startApp();
  await waitForReady(mainApp);
  console.log(`[test] app ready at ${mainApp.base}`);

  let failures = 0;

  const smoke = path.join(ROOT, 'test', 'smoke.mjs');
  if (fs.existsSync(smoke)) {
    console.log('\n[test] test/smoke.mjs');
    const code = await runTestFile(smoke, { BASE: mainApp.base });
    if (code !== 0) failures += 1;
  } else {
    console.log('\n[test] SKIP test/smoke.mjs (not present in this scaffold)');
  }

  const integrationDir = path.join(ROOT, 'test', 'integration');
  const files = fs
    .readdirSync(integrationDir)
    .filter((file) => file.endsWith('.mjs'))
    .sort();

  for (const name of files) {
    const file = path.join(integrationDir, name);
    console.log(`\n[test] ${path.relative(ROOT, file)}`);

    let code;
    if (name === 'throttle.mjs') {
      // Dedicated instance: the main app intentionally runs with high limits.
      const throttleApp = await startApp({
        THROTTLE_PUBLIC_BOOK_LIMIT: '3',
        THROTTLE_LOGIN_LIMIT: '3',
      });
      try {
        await waitForReady(throttleApp);
        code = await runTestFile(file, {
          BASE: mainApp.base,
          THROTTLE_BASE: throttleApp.base,
        });
      } finally {
        await stopApp(throttleApp);
      }
    } else {
      code = await runTestFile(file, { BASE: mainApp.base });
    }

    if (code !== 0) failures += 1;
  }

  return failures;
}

main()
  .then(async (failures) => {
    await cleanup();
    if (failures > 0 || process.exitCode === 1) {
      console.log(`\n[test] FAILED (${failures} file(s))`);
      process.exit(1);
    }
    console.log('\n[test] ALL PASSED');
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('[test] ERROR:', error && error.stack ? error.stack : error);
    try {
      await cleanup();
    } catch (cleanupError) {
      console.error('[cleanup]', cleanupError);
    }
    process.exit(1);
  });
