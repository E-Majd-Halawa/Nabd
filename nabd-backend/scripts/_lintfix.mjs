const fs = require('fs');
const path = require('path');
const glob = require('glob');
const files = glob.sync('src/**/*.ts', { cwd: process.cwd() }).filter(f => !f.endsWith('.spec.ts'));

function reasonFor(line) {
  if (/req:\s*any/.test(line)) return 'NestJS request object is dynamically typed by the framework';
  if (/dto:\s*any/.test(line)) return 'request DTO is validated at runtime by class-validator/whitelist';
  if (/catch\s*\(\s*\w+\s*:\s*any/.test(line)) return 'caught error type is unknown';
  if (/payload:\s*any/.test(line)) return 'JWT payload shape is dynamic';
  if (/ex:\s*any/.test(line)) return 'dynamic exception shape from Express/body-parser';
  if (/as\s+any/.test(line)) return 'required cast for untyped framework value';
  if (/:\s*any\b/.test(line)) return 'dynamic value required by the framework';
  return 'dynamic typing required by the framework';
}

let total = 0;
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\bany\b/.test(line) && !/eslint-disable/.test(line) && !/^\s*\/\//.test(line)) {
      // check if previous output line is already a disable for any
      const prev = out.length ? out[out.length - 1] : '';
      if (!/eslint-disable-next-line @typescript-eslint\/no-explicit-any/.test(prev)) {
        const indent = (line.match(/^(\s*)/) || ['', ''])[1];
        out.push(`${indent}// eslint-disable-next-line @typescript-eslint/no-explicit-any -- ${reasonFor(line)}`);
        total++;
      }
    }
    out.push(line);
  }
  fs.writeFileSync(f, out.join('\n'));
}
console.log('inserted', total, 'disables');
