import { HardwareId } from '../types';

export const VENDOR_LAST_VERIFIED_DATE = '2026-12-16';

export const PROCUREMENT_DISCLOSURE =
  'Indicative market estimates only. External vendor links open live regional listings sorted by price; CrowdFlow does not sell hardware and may earn affiliate commissions on qualifying purchases.';

export const ALLOWED_VENDOR_HOSTS: ReadonlySet<string> = new Set([
  'amazon.in',
  'www.amazon.in',
  'amazon.com',
  'www.amazon.com',
  'www.moglix.com',
  'www.industrybuying.com',
  'dir.indiamart.com',
  'www.uline.com',
  'www.crowdcontrolwarehouse.com',
  'www.grainger.com',
  'www.google.com',
]);

export interface VendorLinkEntry {
  vendorName: string;
  url: string;
  kind: 'buy' | 'rental' | 'marketplace';
  region: 'INR' | 'USD';
  hardwareId: HardwareId;
}

/**
 * Strictly validates external procurement links against ALLOWED_VENDOR_HOSTS and HTTPS protocol.
 */
export function validateVendorUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_VENDOR_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

interface SearchTerms {
  amazonInQuery: string;
  moglixQuery: string;
  industryBuyingQuery: string;
  indiamartQuery: string;
  rentalInQuery: string;
  amazonUsQuery: string;
  ulineQuery: string;
  ccwQuery: string;
  graingerQuery: string;
  rentalUsQuery: string;
}

const HARDWARE_SEARCH_TERMS: Record<HardwareId, SearchTerms> = {
  stanchion_belt: {
    amazonInQuery: 'retractable belt stanchion queue manager barrier',
    moglixQuery: 'queue manager belt stanchion',
    industryBuyingQuery: 'retractable queue manager stanchion',
    indiamartQuery: 'retractable queue manager belt stanchion',
    rentalInQuery: 'queue manager belt stanchion rental near me',
    amazonUsQuery: 'retractable belt barrier stanchion set',
    ulineQuery: 'retractable belt barrier',
    ccwQuery: 'retractable belt stanchion',
    graingerQuery: 'retractable belt stanchion',
    rentalUsQuery: 'stanchion belt barrier rental near me',
  },
  cones_tape: {
    amazonInQuery: 'traffic safety cones barrier caution tape',
    moglixQuery: 'traffic cone safety caution tape',
    industryBuyingQuery: 'traffic safety cone caution tape',
    indiamartQuery: 'safety traffic cones caution tape',
    rentalInQuery: 'traffic cone crowd barrier rental near me',
    amazonUsQuery: 'weighted traffic cones caution tape kit',
    ulineQuery: 'traffic cones',
    ccwQuery: 'traffic cones barrier tape',
    graingerQuery: 'traffic cone barricade tape',
    rentalUsQuery: 'traffic cones barricade rental near me',
  },
  tables_planters: {
    amazonInQuery: 'heavy duty folding utility table 6ft event',
    moglixQuery: 'heavy duty folding table',
    industryBuyingQuery: 'commercial folding table',
    indiamartQuery: 'heavy duty commercial planter box outdoor',
    rentalInQuery: 'folding table planter rental event near me',
    amazonUsQuery: 'heavy duty 6ft commercial folding table',
    ulineQuery: 'folding table',
    ccwQuery: 'planter crowd barrier',
    graingerQuery: 'commercial folding table',
    rentalUsQuery: 'event folding table rental near me',
  },
  steel_barricade: {
    amazonInQuery: 'interlocking steel crowd control barricade barrier',
    moglixQuery: 'crowd control barricade steel',
    industryBuyingQuery: 'steel crowd control barrier',
    indiamartQuery: 'interlocking galvanized steel crowd control barricade',
    rentalInQuery: 'steel crowd control barricade rental near me',
    amazonUsQuery: 'interlocking galvanized steel crowd control barricade',
    ulineQuery: 'steel barricade',
    ccwQuery: 'galvanized steel interlocking barricade',
    graingerQuery: 'steel crowd control barrier',
    rentalUsQuery: 'crowd control steel barricade rental near me',
  },
  water_barrier: {
    amazonInQuery: 'water filled plastic road jersey barrier',
    moglixQuery: 'water filled plastic road barrier',
    industryBuyingQuery: 'water filled jersey barrier',
    indiamartQuery: 'water filled HDPE LLDPE road crowd barrier',
    rentalInQuery: 'water filled jersey barrier rental near me',
    amazonUsQuery: 'water filled plastic jersey barricade barrier',
    ulineQuery: 'water filled barrier',
    ccwQuery: 'water filled jersey barricade',
    graingerQuery: 'water filled barricade',
    rentalUsQuery: 'water filled jersey barrier rental near me',
  },
  anti_crush_stage: {
    amazonInQuery: 'aluminum stage mojo crowd barrier',
    moglixQuery: 'aluminum stage crowd barrier',
    industryBuyingQuery: 'stage crowd barricade',
    indiamartQuery: 'aluminum stage mojo crowd control barrier heavy duty',
    rentalInQuery: 'aluminum stage mojo barrier rental near me',
    amazonUsQuery: 'aluminum stage crowd control barricade',
    ulineQuery: 'stage barricade',
    ccwQuery: 'aluminum stage barrier',
    graingerQuery: 'crowd control barrier heavy duty',
    rentalUsQuery: 'mojo stage barrier rental near me',
  },
  directional_marshal: {
    amazonInQuery: 'high visibility reflective safety vest baton signage',
    moglixQuery: 'reflective safety vest traffic baton',
    industryBuyingQuery: 'high visibility vest marshall baton',
    indiamartQuery: 'crowd marshal pole sign reflective safety vest',
    rentalInQuery: 'event crowd marshal staffing security near me',
    amazonUsQuery: 'high visibility safety vest traffic wand directional sign',
    ulineQuery: 'high visibility safety vest traffic wand',
    ccwQuery: 'directional pole sign holder',
    graingerQuery: 'reflective safety vest traffic baton',
    rentalUsQuery: 'event crowd management staffing rental near me',
  },
  overhead_truss: {
    amazonInQuery: 'aluminum box truss goalpost event banner stand',
    moglixQuery: 'aluminum banner truss stand',
    industryBuyingQuery: 'event aluminum truss frame',
    indiamartQuery: 'aluminum goalpost box truss stage banner',
    rentalInQuery: 'aluminum goalpost box truss rental near me',
    amazonUsQuery: 'aluminum truss goalpost event banner frame',
    ulineQuery: 'banner stand frame',
    ccwQuery: 'overhead directional signage',
    graingerQuery: 'overhead safety banner frame',
    rentalUsQuery: 'event aluminum goalpost truss rental near me',
  },
};

function enc(q: string): string {
  return encodeURIComponent(q.trim());
}

/**
 * Returns strictly allowlisted, lowest-price-sorted regional procurement + local rental links
 * for the given hardware item and currency.
 */
export function getVendorLinksForHardware(
  hardwareId: HardwareId,
  currency: 'USD' | 'INR'
): VendorLinkEntry[] {
  const t = HARDWARE_SEARCH_TERMS[hardwareId];
  const raw: VendorLinkEntry[] =
    currency === 'INR'
      ? [
          {
            vendorName: 'Amazon.in (Price Low→High)',
            url: `https://www.amazon.in/s?k=${enc(t.amazonInQuery)}&s=price-asc-rank`,
            kind: 'buy',
            region: 'INR',
            hardwareId,
          },
          {
            vendorName: 'Moglix',
            url: `https://www.moglix.com/search?q=${enc(t.moglixQuery)}`,
            kind: 'buy',
            region: 'INR',
            hardwareId,
          },
          {
            vendorName: 'Industrybuying',
            url: `https://www.industrybuying.com/search/?q=${enc(t.industryBuyingQuery)}`,
            kind: 'buy',
            region: 'INR',
            hardwareId,
          },
          {
            vendorName: 'IndiaMART Suppliers',
            url: `https://dir.indiamart.com/search.mp?ss=${enc(t.indiamartQuery)}`,
            kind: 'marketplace',
            region: 'INR',
            hardwareId,
          },
          {
            vendorName: 'Local Rentals Near Me',
            url: `https://www.google.com/maps/search/?api=1&query=${enc(t.rentalInQuery)}`,
            kind: 'rental',
            region: 'INR',
            hardwareId,
          },
        ]
      : [
          {
            vendorName: 'Amazon.com (Price Low→High)',
            url: `https://www.amazon.com/s?k=${enc(t.amazonUsQuery)}&s=price-asc-rank`,
            kind: 'buy',
            region: 'USD',
            hardwareId,
          },
          {
            vendorName: 'Crowd Control Warehouse',
            url: `https://www.crowdcontrolwarehouse.com/search?q=${enc(t.ccwQuery)}&sort_by=price-ascending`,
            kind: 'buy',
            region: 'USD',
            hardwareId,
          },
          {
            vendorName: 'ULINE',
            url: `https://www.uline.com/Product/AdvSearchResult?keywords=${enc(t.ulineQuery)}`,
            kind: 'buy',
            region: 'USD',
            hardwareId,
          },
          {
            vendorName: 'Grainger',
            url: `https://www.grainger.com/search?searchQuery=${enc(t.graingerQuery)}`,
            kind: 'buy',
            region: 'USD',
            hardwareId,
          },
          {
            vendorName: 'Local Rentals Near Me',
            url: `https://www.google.com/maps/search/?api=1&query=${enc(t.rentalUsQuery)}`,
            kind: 'rental',
            region: 'USD',
            hardwareId,
          },
        ];

  return raw.filter((entry) => validateVendorUrl(entry.url));
}

export function getAllRegisteredVendorUrls(): VendorLinkEntry[] {
  const all: VendorLinkEntry[] = [];
  for (const id of Object.keys(HARDWARE_SEARCH_TERMS) as HardwareId[]) {
    all.push(...getVendorLinksForHardware(id, 'INR'));
    all.push(...getVendorLinksForHardware(id, 'USD'));
  }
  return all;
}
