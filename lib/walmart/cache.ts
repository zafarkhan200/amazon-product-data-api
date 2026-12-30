import { createHash } from 'node:crypto';
import { storeGet, storeSet } from '../store.js';

export async function walmartCached<T>(options: {
  endpoint: string;
  params: Record<string, unknown>;
  ttlSeconds: number;
  fresh?: boolean;
  loader: () => Promise<T>;
}): Promise<{ data: T; cacheHit: boolean; fetchedAt: string }> {
  const normalized = Object.fromEntries(
    Object.entries(options.params)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const hash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex').slice(0, 24);
  const key = `walmart-api:v1:${options.endpoint}:${hash}`;

  if (!options.fresh) {
    const hit = await storeGet(key);
    if (hit) {
      try {
        return { data: JSON.parse(hit.value) as T, cacheHit: true, fetchedAt: hit.fetched_at };
      } catch {
        // Ignore corrupt entries and refresh from the provider.
      }
    }
  }

  const data = await options.loader();
  const fetchedAt = new Date().toISOString();
  await storeSet(key, JSON.stringify(data), fetchedAt, options.ttlSeconds);
  return { data, cacheHit: false, fetchedAt };
}
