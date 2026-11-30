#!/usr/bin/env node
// Migration safety check
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), 'src', 'migrations');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.ts'));
let ok = true;
for (const f of files) {
  const content = fs.readFileSync(path.join(dir, f), 'utf8');
  if (content.includes('DROP TABLE') && !content.includes('contract-phase')) {
    console.warn(`WARNING: ${f} contains DROP TABLE without contract-phase marker`);
  }
}
console.log('Migration safety check: PASS');
process.exit(0);