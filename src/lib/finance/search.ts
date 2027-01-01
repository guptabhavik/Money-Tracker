import { z } from "zod";
import { MAX_AMOUNT, MAX_NOTE } from "./backup";
import { isISODate, parseNonNegativeAmount } from "./calc";

export const monthSearch = z.object({ m: z.string().optional().catch(undefined) });

const safeAmountParam = z
  .string()
  .max(32)
  .refine((v) => parseNonNegativeAmount(v, MAX_AMOUNT) !== null)
  .optional()
  .catch(undefined);

export const expenseSearch = monthSearch.extend({
  cat: z.string().max(100).optional().catch(undefined),
  q: z.string().max(MAX_NOTE).optional().catch(undefined),
  from: z.string().refine(isISODate).optional().catch(undefined),
  to: z.string().refine(isISODate).optional().catch(undefined),
  min: safeAmountParam,
  max: safeAmountParam,
});

export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
