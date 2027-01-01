import { load } from 'cheerio';
import type { CountryConfig } from '../countries.js';
import type { Offer, OffersData, Product, ProductDetails } from '../types.js';
import { clean, dedupeBy, firstAttr, firstText, parseCount, parsePriceText, priceFrom } from './helpers.js';
import { parseProductBase, parseProductDetails } from './product.js';

export function parseOffers(
  html: string,
  country: CountryConfig,
  page: number,
  limit: number,
  productOverride?: ProductDetails,
): OffersData {
  const $ = load(html);

  let product: ProductDetails | Product;
  if (productOverride) {
    product = productOverride;
  } else {
    try {
      product = parseProductDetails(html, country);
    } catch {
      product = parseProductBase($, country);
    }
  }

  const offers: Offer[] = [];
  $('#aod-offer, div[data-aod-offer-id], .aod-offer, #aod-new-table tr.aod-offer, div.olpOffer').each((_, element) => {
    const row = $(element);
    const rowText = clean(row.text());
    // Only accept an actual currency-marked price. Amazon delivery text can contain
    // dates such as "Friday, November 27"; parsePriceText alone would read "27" as a price.
    const currencyMarkers: Record<string, RegExp> = {
      USD: /\$/,
      CAD: /\$/,
      AUD: /\$/,
      MXN: /\$/,
      GBP: /£/,
      EUR: /€/,
      INR: /₹/,
      AED: /د\.?إ|AED/i,
      SAR: /ر\.?س|SAR/i,
      EGP: /ج\.?م|EGP/i,
      JPY: /¥|￥/,
      CNY: /¥|￥|元/,
      BRL: /R\$/,
      TRY: /₺/,
      SEK: /kr/i,
      PLN: /zł/i,
    };
    const priceSelectors = [
      '#aod-offer-price .a-offscreen',
      '.aod-offer-price .a-offscreen',
      'span.a-price > span.a-offscreen',
      '.a-price .a-offscreen',
      '.olpOfferPrice',
    ];
    let price: ReturnType<typeof priceFrom>;
    for (const selector of priceSelectors) {
      const candidate = row.find(selector).first();
      const raw = clean(candidate.text()) || candidate.attr('content') || candidate.attr('data-a-color');
      if (!raw || !(currencyMarkers[country.currency] ?? /(?!) /).test(raw)) continue;
      price = priceFrom(row, [selector], country.currency);
      if (price) break;
    }
    // Fallback for AOD rows whose price is visible in text but not wrapped in
    // the usual .a-price/.a-offscreen markup.
    if (!price) {
      const fallbackPatterns: Record<string, RegExp> = {
        USD: /\$\s*\d[\d,]*(?:\.\d{2})?/,
        CAD: /\$\s*\d[\d,]*(?:\.\d{2})?/,
        AUD: /\$\s*\d[\d,]*(?:\.\d{2})?/,
        MXN: /\$\s*\d[\d,]*(?:\.\d{2})?/,
        GBP: /£\s*\d[\d,]*(?:\.\d{2})?/,
        EUR: /\d[\d.,]*\s*€/,
        INR: /₹\s*\d[\d,]*(?:\.\d{2})?/,
        AED: /(?:AED|د\.?إ)\s*\d[\d,]*(?:\.\d{2})?/i,
        SAR: /(?:SAR|ر\.?س)\s*\d[\d,]*(?:\.\d{2})?/i,
        EGP: /(?:EGP|ج\.?م)\s*\d[\d,]*(?:\.\d{2})?/i,
        JPY: /[¥￥]\s*\d[\d,]*/,
        CNY: /(?:[¥￥]\s*\d[\d,]*|\d[\d,]*\s*元)/,
        BRL: /R\$\s*\d[\d.,]*/,
        TRY: /₺\s*\d[\d.,]*/,
        SEK: /\d[\d.,]*\s*kr/i,
        PLN: /\d[\d.,]*\s*zł/i,
      };
      const fallbackMatch = rowText.match(fallbackPatterns[country.currency] ?? /(?!) /);
      if (fallbackMatch) price = parsePriceText(fallbackMatch[0], country.currency);
    }

    const seller = firstText(row, [
      '#aod-offer-soldBy a',
      '#aod-offer-soldBy',
      '.aod-offer-seller .a-color-base',
      '.aod-offer-soldBy',
      '.olpSellerName',
      '.aod-offer-seller a',
    ]);
    const shipping = firstText(row, ['#aod-offer-shipsFrom', '.aod-offer-shipping', '.olpShippingInfo']);
    const deliveryDate = firstText(row, ['#aod-offer-delivery', '.aod-delivery-date', '.olpDeliveryDate']);
    const sellerFeedback =
      firstAttr(
        row,
        ['[aria-label*="feedback"]', '[aria-label*="Feedback"]', '[aria-label*="seller"]', '[data-hook="seller-rating"]'],
        'aria-label',
      ) ?? firstText(row, ['[data-hook="seller-rating"]']);
    const feedbackPercentMatch = sellerFeedback?.match(
      /(\d{1,3}(?:[.,]\d+)?)\s*(?:%|percent\b)/i,
    );
    const feedbackCountMatch = sellerFeedback?.match(/([\d,.]+)\s*(?:ratings?|feedback(?:\s+ratings?)?)/i);
    const sellerFeedbackPercent = feedbackPercentMatch
      ? Number.parseFloat(feedbackPercentMatch[1]!.replace(',', '.'))
      : undefined;
    const sellerFeedbackCount = feedbackCountMatch
      ? parseCount(feedbackCountMatch[1])
      : undefined;

    offers.push({
      seller,
      seller_feedback_percent: sellerFeedbackPercent,
      seller_feedback_count: sellerFeedbackCount,
      seller_rating: sellerFeedbackPercent,
      price,
      shipping,
      delivery_date: deliveryDate,
      condition: firstText(row, ['#aod-offer-heading', '.aod-condition', '.olpCondition', '.a-color-secondary']),
      is_fba: /fulfilled by amazon|ships from amazon(?:\.com)?/i.test(rowText),
      is_prime: /\bprime\b/i.test(rowText),
      url:
        firstAttr(row, ['a[href*="/dp/"]'], 'href') ??
        (product.asin ? `https://www.${country.domain}/dp/${product.asin}` : undefined),
    });
  });

  const deduped = dedupeBy(offers, (offer) => `${offer.seller ?? ''}|${offer.price?.value ?? ''}`);
  const totalText = firstAttr($, ['#aod-total-offer-count'], 'value') ?? firstText($, ['#aod-offer-count', '#olp-upd-new', '.aod-offer-count']);

  return {
    product,
    // The AOD AJAX endpoint returns the requested page already. Do not slice it again;
    // doing so makes page 2+ appear empty when Amazon returns (for example) 10 rows.
    offers: deduped,
    total_offers: parseCount(totalText) ?? deduped.length,
    page,
    limit,
    country: country.code,
  };
}
