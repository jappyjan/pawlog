import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { bounded, checkPastDay, requireDog } from "./lib";

const MAX_ROWS = 1000;

export const list = query({
  args: { dogId: v.id("dogs") },
  handler: async (ctx, { dogId }) => {
    await requireDog(ctx, dogId);
    return await ctx.db
      .query("foodChanges")
      .withIndex("by_dog", (q) => q.eq("dogId", dogId))
      .take(MAX_ROWS);
  },
});

const fields = {
  day: v.string(),
  foodId: v.optional(v.id("foods")),
  foodName: v.optional(v.string()),
  previous: v.optional(v.string()),
  note: v.optional(v.string()),
};
type Fields = { day: string; foodId?: Id<"foods">; foodName?: string; previous?: string; note?: string };

/** A linked food must belong to the dog's household; its name is copied. */
async function marker(ctx: MutationCtx, householdId: Id<"households">, f: Fields) {
  let foodName = bounded(f.foodName, 100);
  if (f.foodId) {
    const food = await ctx.db.get(f.foodId);
    if (!food || food.householdId !== householdId) throw new ConvexError("Food not found");
    foodName = food.name;
  }
  if (!foodName) throw new ConvexError("Name is required");
  return {
    day: checkPastDay(f.day),
    foodId: f.foodId,
    foodName,
    previous: bounded(f.previous, 100),
    note: bounded(f.note, 500),
  };
}

/** The dog's rows, as long as there is room for one more. */
async function room(ctx: MutationCtx, dogId: Id<"dogs">) {
  const rows = await ctx.db
    .query("foodChanges")
    .withIndex("by_dog", (q) => q.eq("dogId", dogId))
    .take(MAX_ROWS);
  if (rows.length >= MAX_ROWS) throw new ConvexError("Too many entries");
  return rows;
}

export const add = mutation({
  args: { dogId: v.id("dogs"), ...fields },
  handler: async (ctx, { dogId, ...args }) => {
    const { dog } = await requireDog(ctx, dogId);
    await room(ctx, dogId);
    return await ctx.db.insert("foodChanges", { householdId: dog.householdId, dogId, kind: "marker", ...(await marker(ctx, dog.householdId, args)) });
  },
});

async function own(ctx: MutationCtx, changeId: Id<"foodChanges">) {
  const row = await ctx.db.get(changeId);
  if (!row) throw new ConvexError("Entry not found");
  await requireDog(ctx, row.dogId);
  return row;
}

export const update = mutation({
  args: { changeId: v.id("foodChanges"), ...fields },
  handler: async (ctx, { changeId, ...args }) => {
    const row = await own(ctx, changeId);
    if (row.kind !== "marker") throw new ConvexError("Entry not found");
    await ctx.db.patch(changeId, await marker(ctx, row.householdId, args));
  },
});

/** Hide a wrongly detected switch; removing the row restores it. */
export const dismiss = mutation({
  args: { dogId: v.id("dogs"), day: v.string(), key: v.string() },
  handler: async (ctx, { dogId, day, key }) => {
    const { dog } = await requireDog(ctx, dogId);
    const rows = await room(ctx, dogId);
    const which = bounded(key, 1000);
    if (!which) throw new ConvexError("Entry not found");
    if (rows.some((x) => x.kind === "dismissed" && x.day === day && x.key === which)) return;
    await ctx.db.insert("foodChanges", { householdId: dog.householdId, dogId, kind: "dismissed", day: checkPastDay(day), key: which });
  },
});

export const remove = mutation({
  args: { changeId: v.id("foodChanges") },
  handler: async (ctx, { changeId }) => {
    await own(ctx, changeId);
    await ctx.db.delete(changeId);
  },
});
