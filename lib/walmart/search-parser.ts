import { load } from 'cheerio';
import { upstreamBlocked, upstreamUnavailable } from '../errors.js';
import type { WalmartSearchOutput } from './schemas.js';

type Obj = Record<string, unknown>;

function isObject(value: unknown): value is Obj {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readPath(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!isObject(current)) return undefined;
    current = current[key];
  }
  return current;
}

function numberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const parsed = Number(value.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) && value.trim() !== '' ? parsed : null;
}

function firstPrice(item: Obj, wantedKey: string): number | null {
  const lines = readPath(item, ['priceInfo', 'priceDetails', 'priceLines']);
  if (!Array.isArray(lines)) return null;
  for (const line of lines) {
    if (!isObject(line) || !Array.isArray(line.values)) continue;
    for (const entry of line.values) {
      if (!isObject(entry) || entry.key !== wantedKey) continue;
      const value = numberValue(entry.value);
      if (value !== null) return value;
    }
  }
  return null;
}

function productUrl(canonicalUrl: unknown): string | null {
  if (typeof canonicalUrl !== 'string' || !canonicalUrl.trim()) return null;
  try {
    const url = new URL(canonicalUrl, 'https://www.walmart.com');
    if (url.hostname !== 'www.walmart.com' && url.hostname !== 'walmart.com') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function extractNextData(html: string): unknown {
  const $ = load(html);
  const raw = $('#__NEXT_DATA__').text();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    throw upstreamUnavailable('Walmart returned an unreadable search payload');
  }
}

function detectChallenge(html: string): void {
  const sample = html.slice(0, 120_000);
  if (/robot or human|robot check|captcha|access denied|unusual traffic|verify you are human/i.test(sample)) {
    throw upstreamBlocked('Walmart blocked the search request or returned a verification page');
  }
}

export function parseWalmartSearch(html: string, query: string, page: number): WalmartSearchOutput {
  detectChallenge(html);
  const nextData = extractNextData(html);
  if (!isObject(nextData)) {
    throw upstreamUnavailable('Walmart search page did not contain its expected Next.js data');
  }

  const searchResult = readPath(nextData, ['props', 'pageProps', 'initialData', 'searchResult']);
  if (!isObject(searchResult) || !Array.isArray(searchResult.itemStacks)) {
    throw upstreamUnavailable('Walmart search response structure has changed');
  }

  const rawItems = searchResult.itemStacks.flatMap((stack) =>
    isObject(stack) && Array.isArray(stack.items) ? stack.items : [],
  );

  const products = rawItems.flatMap((raw): WalmartSearchOutput['products'] => {
    if (!isObject(raw)) return [];
    const itemId = raw.usItemId;
    const title = raw.name;
    const url = productUrl(raw.canonicalUrl);
    if ((typeof itemId !== 'string' && typeof itemId !== 'number') || String(itemId).trim() === '' || typeof title !== 'string' || !url) return [];

    const priceDetails = readPath(raw, ['priceInfo', 'priceDetails']);
    const currency = isObject(priceDetails) && typeof priceDetails.currency === 'string'
      ? priceDetails.currency
      : null;
    const rating = numberValue(raw.averageRating);
    const reviewCount = numberValue(raw.numberOfReviews);
    const image = readPath(raw, ['imageInfo', 'thumbnailUrl']);
    const availabilityV2 = readPath(raw, ['availabilityStatusV2', 'display']);

    return [{
      item_id: String(itemId),
      title,
      url,
      photo: typeof image === 'string' && image.startsWith('https://') ? image : null,
      price: firstPrice(raw, 'PRICE') ?? firstPrice(raw, 'CURRENT_PRICE') ?? firstPrice(raw, 'DISCOUNTED_PRICE'),
      original_price: firstPrice(raw, 'WAS_PRICE'),
      currency,
      rating,
      review_count: reviewCount === null ? null : Math.max(0, Math.trunc(reviewCount)),
      availability: typeof availabilityV2 === 'string'
        ? availabilityV2
        : typeof raw.availabilityStatus === 'string' ? raw.availabilityStatus : null,
      seller: typeof raw.sellerName === 'string' ? raw.sellerName : null,
    }];
  });

  const total = numberValue(searchResult.aggregatedCount);
  return {
    marketplace: 'US',
    query,
    page,
    total_products: total === null ? products.length : Math.max(0, Math.trunc(total)),
    products,
  };
}
