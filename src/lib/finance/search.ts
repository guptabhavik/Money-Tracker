import { z } from "zod";
import { isISODate } from "./calc";

export const monthSearch = z.object({ m: z.string().optional().catch(undefined) });

export const expenseSearch = monthSearch.extend({
  cat: z.string().max(100).optional().catch(undefined),
  from: z.string().refine(isISODate).optional().catch(undefined),
  to: z.string().refine(isISODate).optional().catch(undefined),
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
