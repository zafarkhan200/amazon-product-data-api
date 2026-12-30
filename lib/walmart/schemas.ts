import { z } from 'zod';

const booleanParam = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off', ''].includes(normalized)) return false;
  return value;
}, z.boolean().default(false));

export const walmartSearchInputSchema = z.object({
  query: z.string().trim().min(1, 'query is required').max(200),
  page: z.coerce.number().int().min(1).max(20).default(1),
  fresh: booleanParam,
}).strict();

const nullableString = z.string().nullable();
const nullableNumber = z.number().finite().nullable();

export const walmartProductSchema = z.object({
  item_id: z.string().min(1),
  title: z.string().min(1),
  url: z.string().url(),
  photo: nullableString,
  price: nullableNumber,
  original_price: nullableNumber,
  currency: z.string().nullable(),
  rating: nullableNumber,
  review_count: z.number().int().nonnegative().nullable(),
  availability: nullableString,
  seller: nullableString,
});

export const walmartSearchOutputSchema = z.object({
  marketplace: z.literal('US'),
  query: z.string(),
  page: z.number().int().positive(),
  total_products: z.number().int().nonnegative(),
  products: z.array(walmartProductSchema),
});

export type WalmartSearchInput = z.infer<typeof walmartSearchInputSchema>;
export type WalmartSearchOutput = z.infer<typeof walmartSearchOutputSchema>;
