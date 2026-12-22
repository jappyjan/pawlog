import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { clean, requireHousehold } from "./lib";
import { foodKind, foodUnit } from "./schema";
import { normalizeIngredients } from "./ingredients";

const fields = {
  name: v.string(),
  brand: v.optional(v.string()),
  kind: foodKind,
  unit: foodUnit,
  kcalPer: v.optional(v.number()),
  defaultQty: v.optional(v.number()),
  notes: v.optional(v.string()),
  /** Left out keeps the tags (old clients), null removes them, [] means "none of these". */
  ingredients: v.optional(v.union(v.array(v.string()), v.null())),
};

async function householdFoods(ctx: QueryCtx, householdId: Id<"households">) {
  const foods = await ctx.db
    .query("foods")
    .withIndex("by_household", (q) => q.eq("householdId", householdId))
    .collect();
  return foods.sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
}

/** The household's food library (shared by all dogs). Archived foods come last. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const { householdId } = await requireHousehold(ctx);
    return (await householdFoods(ctx, householdId)).filter((f) => !f.deleted);
  },
});

/** Including deleted foods, to make sense of meals logged with them. */
export const all = query({
  args: {},
  handler: async (ctx) => {
    const { householdId } = await requireHousehold(ctx);
    return await householdFoods(ctx, householdId);
  },
});

/** Ingredient names as the household already spells them, on foods and in every dog's trials. */
export async function knownIngredients(ctx: QueryCtx, householdId: Id<"households">) {
  const foods = await householdFoods(ctx, householdId);
  const dogs = await ctx.db
    .query("dogs")
    .withIndex("by_household", (q) => q.eq("householdId", householdId))
    .collect();
  const trials = await Promise.all(
    dogs.map((d) =>
      ctx.db
        .query("trials")
        .withIndex("by_dog", (q) => q.eq("dogId", d._id))
        .collect(),
    ),
  );
  return [...foods.flatMap((f) => f.ingredients ?? []), ...trials.flat().flatMap((t) => [...t.ingredients, ...t.reintros.flatMap((r) => r.ingredients)])];
}

async function tags(ctx: MutationCtx, householdId: Id<"households">, list: string[] | null | undefined) {
  if (list === undefined) return {};
  if (list === null) return { ingredients: undefined };
  return { ingredients: normalizeIngredients(list, await knownIngredients(ctx, householdId)) };
}

function check(f: { name?: string; kcalPer?: number; defaultQty?: number }) {
  if (!f.name) throw new ConvexError("Name is required");
  if (f.kcalPer !== undefined && (f.kcalPer < 0 || f.kcalPer > 10_000)) throw new ConvexError("Calories look off");
  if (f.defaultQty !== undefined && f.defaultQty < 0) throw new ConvexError("Portion can't be negative");
}

export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const { householdId } = await requireHousehold(ctx);
    const { ingredients, ...f } = clean(args);
    check(f);
    return await ctx.db.insert("foods", { ...f, ...(await tags(ctx, householdId, ingredients)), householdId, archived: false });
  },
});

async function own(ctx: MutationCtx, foodId: Id<"foods">, deletedToo = false) {
  const { householdId } = await requireHousehold(ctx);
  const food = await ctx.db.get(foodId);
  if (!food || food.householdId !== householdId || (food.deleted && !deletedToo)) throw new ConvexError("Food not found");
  return food;
}

export const update = mutation({
  args: { foodId: v.id("foods"), ...fields },
  handler: async (ctx, { foodId, ...rest }) => {
    const food = await own(ctx, foodId);
    const { ingredients, ...f } = clean(rest);
    check(f);
    await ctx.db.patch(foodId, { ...f, ...(await tags(ctx, food.householdId, ingredients)) });
  },
});

/** Tags apply to past meals too, so this also works for deleted foods. */
export const setIngredients = mutation({
  args: { foodId: v.id("foods"), ingredients: v.union(v.array(v.string()), v.null()) },
  handler: async (ctx, { foodId, ingredients }) => {
    const food = await own(ctx, foodId, true);
    await ctx.db.patch(foodId, await tags(ctx, food.householdId, ingredients));
  },
});

/** Logged meals keep their own copy of name/kcal, so archiving never changes history. */
export const setArchived = mutation({
  args: { foodId: v.id("foods"), archived: v.boolean() },
  handler: async (ctx, { foodId, archived }) => {
    await own(ctx, foodId);
    await ctx.db.patch(foodId, { archived });
  },
});

/** Hidden rather than deleted, so past meals keep their ingredients and calories. */
export const remove = mutation({
  args: { foodId: v.id("foods") },
  handler: async (ctx, { foodId }) => {
    await own(ctx, foodId, true);
    await ctx.db.patch(foodId, { deleted: true, archived: true });
  },
});
