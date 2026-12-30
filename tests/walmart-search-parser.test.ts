import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseWalmartSearch } from '../lib/walmart/search-parser.js';

const fixture = readFileSync(new URL('./fixtures/walmart-search-us.html', import.meta.url), 'utf8');

describe('parseWalmartSearch', () => {
  it('extracts product data and prices from Walmart Next.js search data', () => {
    const result = parseWalmartSearch(fixture, 'wireless mouse', 1);
    expect(result.marketplace).toBe('US');
    expect(result.total_products).toBe(1);
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({
      item_id: '13802306327',
      title: 'Logitech Silent Wireless Mouse, Black, Walmart Exclusive',
      url: 'https://www.walmart.com/ip/Logitech-Silent-Wireless-Mouse-Black/13802306327?classType=VARIANT',
      price: 9.88,
      original_price: 13.83,
      currency: 'USD',
      rating: 4.5,
      review_count: 6810,
      availability: 'In stock',
      seller: 'Walmart.com',
    });
  });

  it('returns an empty result for a valid no-product item stack', () => {
    const html = fixture.replace('"usItemId": "13802306327"', '"usItemId": ""');
    expect(parseWalmartSearch(html, 'none', 1).products).toHaveLength(0);
  });

  it('rejects robot or human challenge pages even when HTML is returned', () => {
    expect(() => parseWalmartSearch('<html><title>Robot or human?</title></html>', 'mouse', 1)).toThrow(/blocked/i);
  });

  it('rejects an unexpected page structure instead of returning false empty results', () => {
    const html = '<html><script id="__NEXT_DATA__">{"props":{"pageProps":{}}}</script></html>';
    expect(() => parseWalmartSearch(html, 'mouse', 1)).toThrow(/structure has changed/i);
  });
});
