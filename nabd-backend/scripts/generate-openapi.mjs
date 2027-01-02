// Generates openapi.json from controller decorators (no extra dependency).
// Route-level documentation only: method, path, permission/public marker.
// Run: node scripts/generate-openapi.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.controller.ts') ? [p] : [];
  });
}

const paths = {};
for (const file of walk(src)) {
  const text = readFileSync(file, 'utf8');
  // Split per controller class so each route binds to its @Controller prefix.
  const parts = text.split(/@Controller\(([^)]*)\)/);
  // parts: [pre, prefix1, body1, prefix2, body2, ...]
  for (let i = 1; i < parts.length; i += 2) {
    const prefix = (parts[i].match(/'([^']*)'/)?.[1] ?? '').replace(/^\/|\/$/g, '');
    const body = parts[i + 1] ?? '';
    const routeRe = /@(Get|Post|Put|Patch|Delete)\(([^)]*)\)/g;
    let m;
    while ((m = routeRe.exec(body)) !== null) {
      const method = m[1].toLowerCase();
      const sub = (m[2].match(/'([^']*)'/)?.[1] ?? '').replace(/^\/|\/$/g, '');
      const full = '/api' + (prefix ? '/' + prefix : '') + (sub ? '/' + sub : '');
      const openapiPath = full.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '{$1}');
      // Decorators immediately above the route carry @Perm/@Public.
      const before = body.slice(Math.max(0, m.index - 400), m.index);
      const perm = [...before.matchAll(/@Perm\('([^']+)'\)/g)].pop()?.[1];
      const isPublic = /@Public\(\)/.test(before.slice(before.lastIndexOf('\n\n')));
      const params = [...full.matchAll(/:([A-Za-z_][A-Za-z0-9_]*)/g)].map((x) => ({
        name: x[1],
        in: 'path',
        required: true,
        schema: { type: 'string' },
      }));
      paths[openapiPath] ??= {};
      paths[openapiPath][method] = {
        summary: perm ? `Requires permission: ${perm}` : isPublic ? 'Public route' : 'Authenticated route',
        ...(params.length ? { parameters: params } : {}),
        ...(isPublic ? { security: [] } : {}),
        responses: {
          200: { description: 'OK' },
          400: { description: 'Validation failed' },
          401: { description: 'Unauthenticated' },
          403: { description: 'Forbidden (permission)' },
          404: { description: 'Not found (also used for out-of-scope records)' },
          409: { description: 'Conflict' },
        },
      };
    }
  }
}

const doc = {
  openapi: '3.0.3',
  info: {
    title: 'Nabd Clinic API',
    version: '1.0.0',
    description:
      'Generated from controller decorators by scripts/generate-openapi.mjs. ' +
      'Route/permission map only; request/response bodies follow the panel shapes documented in the code.',
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
  },
  security: [{ bearerAuth: [] }],
  paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
};

writeFileSync(join(root, 'openapi.json'), JSON.stringify(doc, null, 2) + '\n');
const ops = Object.values(paths).reduce((n, p) => n + Object.keys(p).length, 0);
console.log(`openapi.json: ${Object.keys(paths).length} paths, ${ops} operations`);
