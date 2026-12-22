/** Built-in ingredient ids, shared by client and server. Names are translated under `ingredient.*`. */
export const INGREDIENTS = [
  "chicken", "beef", "pork", "lamb", "turkey", "duck", "goose", "quail", "salmon", "tuna", "whiteFish",
  "egg", "dairy", "kangaroo", "horse", "venison", "rabbit", "goat", "ostrich", "buffalo", "wildBoar",
  "reindeer", "insect", "wheat", "corn", "rice", "oats", "potato", "sweetPotato", "pea", "soy",
] as const;

export type BuiltinIngredient = (typeof INGREDIENTS)[number];

export const MAX_INGREDIENTS = 30;
export const MAX_INGREDIENT_LENGTH = 40;

/**
 * Trim, drop empties and dedupe case-insensitively. A name that matches a known spelling
 * (a built-in id or one already used in the household) takes that spelling.
 */
export function normalizeIngredients(list: string[], known: string[] = []): string[] {
  const spelling = new Map<string, string>();
  for (const k of [...INGREDIENTS, ...known]) if (!spelling.has(k.toLowerCase())) spelling.set(k.toLowerCase(), k);
  const out = new Map<string, string>();
  for (const raw of list) {
    const name = raw.trim().replace(/\s+/g, " ").slice(0, MAX_INGREDIENT_LENGTH);
    if (!name) continue;
    const key = name.toLowerCase();
    if (!out.has(key)) out.set(key, spelling.get(key) ?? name);
  }
  return [...out.values()].slice(0, MAX_INGREDIENTS);
}
