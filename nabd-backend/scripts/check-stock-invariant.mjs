#!/usr/bin/env node
// Stock invariant checker (step 20).
// Fails (exit 1) if any medicine's cached stock differs from SUM(batch qty),
// or if any batch/medicine quantity is negative.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('check-stock-invariant: DATABASE_URL is required');
  process.exit(2);
}

const client = new Client({ connectionString: url });
await client.connect();
try {
  const mismatch = await client.query(
    `SELECT m.id, m.name, m.stock, COALESCE(SUM(b.qty), 0)::int AS batch_sum
       FROM medicines m
       LEFT JOIN med_batches b ON b.medicine_id = m.id
      GROUP BY m.id
     HAVING m.stock <> COALESCE(SUM(b.qty), 0)
      ORDER BY m.id`,
  );
  const negativeBatches = await client.query(
    `SELECT id, medicine_id, qty FROM med_batches WHERE qty < 0 ORDER BY id`,
  );
  const negativeStock = await client.query(
    `SELECT id, name, stock FROM medicines WHERE stock < 0 ORDER BY id`,
  );

  const problems = mismatch.rowCount + negativeBatches.rowCount + negativeStock.rowCount;
  if (problems > 0) {
    console.error('STOCK INVARIANT FAILED');
    for (const r of mismatch.rows) {
      console.error(`  medicine ${r.id} (${r.name}): stock=${r.stock} batch_sum=${r.batch_sum}`);
    }
    for (const r of negativeBatches.rows) {
      console.error(`  negative batch ${r.id} (medicine ${r.medicine_id}): qty=${r.qty}`);
    }
    for (const r of negativeStock.rows) {
      console.error(`  negative stock medicine ${r.id} (${r.name}): stock=${r.stock}`);
    }
    process.exitCode = 1;
  } else {
    const count = await client.query(`SELECT count(*)::int AS n FROM medicines`);
    console.log(`stock invariant OK (${count.rows[0].n} medicines checked)`);
  }
} finally {
  await client.end();
}
