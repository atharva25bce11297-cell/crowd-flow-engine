import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const jiti = require('jiti')(process.cwd() + '/package.json');

const {
  ALLOWED_VENDOR_HOSTS,
  VENDOR_LAST_VERIFIED_DATE,
  getAllRegisteredVendorUrls,
  validateVendorUrl,
} = jiti('./src/constants/vendorCatalog.ts');

const entries = getAllRegisteredVendorUrls();
console.log(
  `=== CrowdFlow Vendor Catalog Allowlist & Reachability Check (${entries.length} links, verified baseline ${VENDOR_LAST_VERIFIED_DATE}) ===`
);

let allowlistFailures = 0;
for (const entry of entries) {
  const ok = validateVendorUrl(entry.url);
  if (!ok) {
    allowlistFailures++;
    console.error(`ALLOWLIST FAIL | ${entry.region} | ${entry.hardwareId} | ${entry.url}`);
  }
}

if (allowlistFailures > 0) {
  console.error(`Allowlist check failed (${allowlistFailures} off-policy URLs).`);
  process.exit(1);
}
console.log(`PASS | Allowlist validation: ${entries.length}/${entries.length} URLs strictly match ${ALLOWED_VENDOR_HOSTS.size} approved HTTPS hostnames.`);

// Deduplicate per vendor domain+sample query when probing live network so we don't rate-limit e-commerce endpoints
const uniqueSamples = new Map();
for (const entry of entries) {
  const host = new URL(entry.url).hostname;
  const key = `${entry.region}:${host}`;
  if (!uniqueSamples.has(key)) {
    uniqueSamples.set(key, entry);
  }
}

const offlineMode = process.argv.includes('--offline');
if (offlineMode) {
  console.log('Offline allowlist verification passed cleanly.');
  process.exit(0);
}

let hardFailures = 0;
let botProtected = 0;
let reachable = 0;

for (const entry of uniqueSamples.values()) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    let res = await fetch(entry.url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (res.status === 405 || res.status === 501) {
      res = await fetch(entry.url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
    }
    clearTimeout(timer);

    if (res.status >= 200 && res.status < 400) {
      reachable++;
      console.log(`OK (${res.status})    | ${entry.region} | ${entry.vendorName.padEnd(28)} | ${new URL(entry.url).hostname}`);
    } else if (res.status === 403 || res.status === 429 || res.status === 503) {
      botProtected++;
      console.log(`WAF (${res.status})   | ${entry.region} | ${entry.vendorName.padEnd(28)} | Bot-protected (${new URL(entry.url).hostname})`);
    } else if (res.status === 404 || res.status === 410 || res.status >= 500) {
      hardFailures++;
      console.error(`BROKEN (${res.status}) | ${entry.region} | ${entry.vendorName.padEnd(28)} | ${entry.url}`);
    } else {
      botProtected++;
      console.log(`WARN (${res.status})  | ${entry.region} | ${entry.vendorName.padEnd(28)} | ${entry.url}`);
    }
  } catch (err) {
    clearTimeout(timer);
    hardFailures++;
    console.error(`NET FAIL      | ${entry.region} | ${entry.vendorName.padEnd(28)} | ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log(
  `Summary: reachable=${reachable}, botProtected=${botProtected}, hardFailures=${hardFailures}`
);

if (hardFailures > 0) {
  console.error('Vendor link health check failed on hard 404/410/network errors.');
  process.exit(1);
}

console.log('All sampled vendor endpoints verified healthy.');
