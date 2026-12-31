import { z } from "zod";

export const monthSearch = z.object({ m: z.string().optional() });

export const expenseSearch = monthSearch.extend({
  cat: z.string().optional(),
  q: z.string().optional(),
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
