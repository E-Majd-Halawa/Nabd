#!/usr/bin/env node
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { DataSource } = require('typeorm');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_URL = process.env.TEST_DB_ADMIN_URL || 'postgres://nabd:nabd@localhost:55432/postgres';
const DB_NAME = 'nabd_explain';
const TEST_URL = (() => { const u = new URL(ADMIN_URL); u.pathname = '/' + DB_NAME; return u.toString(); })();

const quoteIdent = (n) => '"' + n.replace(/"/g, '""') + '"';
const adminExec = async (sql) => {
  const c = new Client({ connectionString: ADMIN_URL });
  await c.connect();
  try { await c.query(sql); } finally { await c.end(); }
};

// create db
await adminExec(`DROP DATABASE IF EXISTS ${quoteIdent(DB_NAME)} WITH (FORCE)`);
await adminExec(`CREATE DATABASE ${quoteIdent(DB_NAME)}`);
console.log('created', DB_NAME);

// migrate
const migDir = path.join(ROOT, 'dist', 'migrations');
const migrations = require('fs').readdirSync(migDir).filter(f => /^\d+-.+\.js$/.test(f)).sort().map(f => {
  const mod = require(path.join(migDir, f));
  return Object.values(mod).find(v => typeof v === 'function' && v.prototype && typeof v.prototype.up === 'function');
});
const ds = new DataSource({ type: 'postgres', url: TEST_URL, migrations, logging: false });
await ds.initialize();
await ds.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
await ds.runMigrations();
console.log('migrations applied');

// generate 50k rows
await ds.query(`
  INSERT INTO appointments (doctor_id, patient_id, date, time, status, active, version)
  SELECT (1 + ((g / (365 * 18))::int % 10)),
         (1 + (g % 100)),
         (DATE '2026-01-01' + (((g / 18)::int) % 365)),
         (LPAD((((g % 18) / 2)::int + 8)::text, 2, '0') || ':' || CASE WHEN (g % 18) % 2 = 0 THEN '00' ELSE '30' END),
         'محجوز', true, 1
  FROM generate_series(1, 50000) AS g
`);
const cnt = await ds.query('SELECT count(*)::int AS c FROM appointments');
console.log('rows:', cnt[0].c);

// EXPLAIN
const plan = await ds.query(`
  EXPLAIN (ANALYZE, BUFFERS)
  SELECT id, doctor_id, date, time FROM appointments
  WHERE (date, time, id) > ('2026-06-15'::date, '10:00'::varchar, 25000)
  ORDER BY date ASC, time ASC, id ASC
  LIMIT 101
`);
console.log('--- EXPLAIN PLAN ---');
for (const r of plan) console.log(r['QUERY PLAN']);
console.log('--- END PLAN ---');

await ds.destroy();
await adminExec(`DROP DATABASE IF EXISTS ${quoteIdent(DB_NAME)} WITH (FORCE)`);
console.log('dropped', DB_NAME);
