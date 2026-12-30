import { fetchTimeout, upstreamBlocked, upstreamUnavailable } from '../errors.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function providerUrl(template: string, targetUrl: string): string {
  let result = template.replace('{url}', encodeURIComponent(targetUrl));
  const separator = result.includes('?') ? '&' : '?';
  if (!/[?&]proxy_country=/i.test(result)) result += `${separator}proxy_country=us`;
  const nextSeparator = result.includes('?') ? '&' : '?';
  if (!/[?&]mode=/i.test(result) && !/[?&]premium_proxy=/i.test(result)) {
    result += `${nextSeparator}mode=auto`;
  }
  if (!template.includes('{url}')) {
    const joiner = result.includes('?') ? '&' : '?';
    result += `${joiner}url=${encodeURIComponent(targetUrl)}`;
  }
  return result;
}

export async function fetchWalmartSearchPage(query: string, page: number): Promise<string> {
  const template = process.env.WALMART_SCRAPER_API_URL;
  if (!template) {
    throw upstreamUnavailable('Walmart search is not configured: WALMART_SCRAPER_API_URL is missing');
  }

  const target = new URL('https://www.walmart.com/search');
  target.searchParams.set('q', query);
  if (page > 1) target.searchParams.set('page', String(page));

  const timeout = Number(process.env.FETCH_TIMEOUT_MS ?? 12_000);
  let response: Response;
  try {
    response = await fetch(providerUrl(template, target.toString()), {
      headers: {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9',
        'user-agent': USER_AGENT,
        'cache-control': 'no-cache',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(Number.isFinite(timeout) && timeout > 0 ? timeout : 12_000),
    });
  } catch (error) {
    if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) throw fetchTimeout();
    throw upstreamUnavailable('Unable to reach the Walmart scraping provider');
  }

  const html = await response.text();
  if (response.status === 403 || response.status === 429) {
    throw upstreamBlocked(`Walmart scraping provider returned HTTP ${response.status}`);
  }
  if (response.status >= 500) throw upstreamUnavailable(`Walmart scraping provider returned HTTP ${response.status}`);
  if (!response.ok) throw upstreamUnavailable(`Walmart scraping provider returned HTTP ${response.status}`);
  if (/robot or human|robot check|captcha|access denied|verify you are human/i.test(html.slice(0, 120_000))) {
    throw upstreamBlocked('Walmart returned a verification page instead of search results');
  }
  if (!html.includes('__NEXT_DATA__')) {
    throw upstreamUnavailable('Walmart provider response did not contain a Walmart search page');
  }
  return html;
}
