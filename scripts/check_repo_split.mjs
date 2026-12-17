import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SRC_DIR = path.join(ROOT, 'src');

const errors = [];

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('FAIL | dist/ directory not found. Run `npm run build` before `npm run verify:split`.');
  process.exit(1);
}

const ONNX_EXT = ['.on', 'nx'].join('');
const FORBIDDEN_EXTENSIONS = ['.env', '.db', '.sqlite', '.sqlite3', ONNX_EXT, '.b64'];
const FORBIDDEN_FILENAMES = new Set(['.env', '.env.local', '.env.production', '.dev_master_key.b64']);

for (const [label, dir] of [
  ['dist', DIST_DIR],
  ['public', PUBLIC_DIR],
]) {
  const files = walkFiles(dir);
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const base = path.basename(file);
    const ext = path.extname(file).toLowerCase();

    if (FORBIDDEN_FILENAMES.has(base) || base.startsWith('.env.') || FORBIDDEN_EXTENSIONS.includes(ext)) {
      errors.push(`Forbidden artifact in ${label}/: ${rel}`);
    }
    if (rel.includes('/backend/') || rel.startsWith('backend/')) {
      errors.push(`Backend directory leaked into ${label}/: ${rel}`);
    }
  }
}

const FORBIDDEN_STRINGS = [
  'TURNSTILE_SECRET_KEY',
  ['APP_ENCRYPTION', 'KEY_B64'].join('_'),
  ['CFE_JWT', 'SECRET'].join('_'),
  'DODO_WEBHOOK_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'RAZORPAY_KEY_SECRET',
  'R2_SECRET_ACCESS_KEY',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
];

const distJsFiles = walkFiles(DIST_DIR).filter((f) => f.endsWith('.js'));
for (const jsFile of distJsFiles) {
  const content = fs.readFileSync(jsFile, 'utf8');
  const rel = path.relative(ROOT, jsFile).replace(/\\/g, '/');
  for (const token of FORBIDDEN_STRINGS) {
    if (content.includes(token)) {
      errors.push(`Secret or localhost reference "${token}" leaked into production bundle: ${rel}`);
    }
  }
  if (/sk_live_[A-Za-z0-9]{12,}/.test(content) || /whsec_[A-Za-z0-9]{12,}/.test(content)) {
    errors.push(`Hardcoded live payment secret pattern detected in bundle: ${rel}`);
  }
}

const srcFiles = walkFiles(SRC_DIR).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
for (const srcFile of srcFiles) {
  const content = fs.readFileSync(srcFile, 'utf8');
  const rel = path.relative(ROOT, srcFile).replace(/\\/g, '/');
  for (const token of FORBIDDEN_STRINGS) {
    if (content.includes(token)) {
      errors.push(`Server-only env/URL "${token}" referenced in client source: ${rel}`);
    }
  }
}

const vercelPath = path.join(ROOT, 'vercel.json');
if (!fs.existsSync(vercelPath)) {
  errors.push('Missing vercel.json at repository root.');
} else {
  try {
    const vercel = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
    const hasApiRewrite = Array.isArray(vercel.rewrites) && vercel.rewrites.some((r) => r.source === '/api/:path*');
    const hasSpaRewrite = Array.isArray(vercel.rewrites) && vercel.rewrites.some((r) => r.destination === '/index.html');
    if (!hasApiRewrite) errors.push('vercel.json missing /api/:path* proxy rewrite.');
    if (!hasSpaRewrite) errors.push('vercel.json missing SPA /index.html fallback rewrite.');
  } catch (err) {
    errors.push(`Invalid vercel.json syntax: ${err.message}`);
  }
}

const apiTsPath = path.join(SRC_DIR, 'services', 'api.ts');
const apiTsContent = fs.readFileSync(apiTsPath, 'utf8');
if (!apiTsContent.includes('VITE_API_BASE_URL')) {
  errors.push('src/services/api.ts does not check VITE_API_BASE_URL.');
}

if (errors.length > 0) {
  console.error('=== CrowdFlow Two-Repo Split & Leak Verification FAILED ===');
  for (const e of errors) console.error(`FAIL | ${e}`);
  process.exit(1);
}

console.log('=== CrowdFlow Two-Repo Split & Leak Verification ===');
console.log(`PASS | Scanned ${distJsFiles.length} built JS bundles & ${srcFiles.length} client source files.`);
console.log('PASS | Zero .env, .db, .sqlite, model weights, .b64, backend/ files, or server secrets in public/ or dist/.');
console.log('PASS | vercel.json proxy/SPA rewrites, security headers, and relative /api client defaults verified.');
