# Walmart US Search API

## Endpoint

`GET /walmart/search?query=wireless%20mouse&page=1`

The endpoint searches Walmart.com in the United States only. It is deliberately separate from the Amazon country configuration and Amazon scraper client.

## Required Vercel environment variable

Configure `WALMART_SCRAPER_API_URL` for the API deployment. Keep the provider API key inside the value stored in Vercel environment variables; never put it in source control or Android code.

For a ZenRows Fetch API template, use the provider's documented endpoint shape with an encoded URL placeholder, for example:

```text
https://api.zenrows.com/v1/?apikey=YOUR_SECRET_KEY&url={url}
```

The Walmart fetcher adds `proxy_country=us` and `mode=auto` if they are not already present. ZenRows documents that country targeting requires an eligible proxy mode. Confirm the active ZenRows plan and per-request pricing before enabling production traffic; this option may incur residential-proxy usage costs.

The Amazon `SCRAPER_API_URL` and `lib/fetcher.ts` are not changed by this feature. If `WALMART_SCRAPER_API_URL` is missing, the endpoint returns a clear 503 configuration error rather than silently falling back to Amazon or direct Walmart access.

## Response

The standard API envelope contains `data.marketplace = "US"`, `query`, `page`, `total_products`, and `products`. Each product includes its Walmart item ID, title, canonical Walmart URL, image, current and original price, currency, rating, review count, availability, and seller where Walmart provides them. Unknown optional fields are returned as `null`; values are not fabricated.

## Cache and blocking behavior

Walmart search uses a separate `walmart-api:v1` cache namespace with a five-minute TTL. `fresh=true` bypasses that cache. A Walmart robot/verification page is returned as an upstream-blocked error even when the provider HTTP status is 200. Unexpected page structures are reported as upstream errors rather than being represented as a successful empty search.

## Scope

This phase implements Walmart US search only. It does not implement product details, reviews, offers/competition analysis, price tracking, alerts, UK or other Walmart marketplaces, or Android integration.
