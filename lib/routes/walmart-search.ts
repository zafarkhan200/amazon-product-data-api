import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';
import { badRequest, ApiError } from '../errors.js';
import { ok } from '../response.js';
import { fetchWalmartSearchPage } from '../walmart/fetcher.js';
import { walmartCached } from '../walmart/cache.js';
import { parseWalmartSearch } from '../walmart/search-parser.js';
import { walmartSearchInputSchema, walmartSearchOutputSchema } from '../walmart/schemas.js';

export const walmartSearchRoutes = new Hono<AppEnv>();

walmartSearchRoutes.get('/', async (c) => {
  const parsed = walmartSearchInputSchema.safeParse(c.req.query());
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'request'}: ${issue.message}`).join('; ');
    throw badRequest(`Invalid parameters: ${detail}`);
  }

  const params = parsed.data;
  const result = await walmartCached({
    endpoint: 'search',
    params: { query: params.query, page: params.page },
    ttlSeconds: 5 * 60,
    fresh: params.fresh,
    loader: async () => {
      const html = await fetchWalmartSearchPage(params.query, params.page);
      return parseWalmartSearch(html, params.query, params.page);
    },
  });

  const validated = walmartSearchOutputSchema.safeParse(result.data);
  if (!validated.success) {
    console.warn('[walmart_search] output schema mismatch', validated.error.issues);
    throw new ApiError(502, 'Walmart data did not match the expected response schema');
  }

  return ok(c, validated.data, {
    parameters: { query: params.query, page: params.page, marketplace: 'US' },
    cacheHit: result.cacheHit,
    fetchedAt: result.fetchedAt,
  });
});
