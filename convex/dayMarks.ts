import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { checkDay, checkPastDay, requireDog, requireDogRows } from "./lib";

/** The dog's fully logged days in [from, to]. */
export const list = query({
  args: { dogId: v.id("dogs"), from: v.string(), to: v.string() },
  handler: async (ctx, { dogId, from, to }) => {
    checkDay(from);
    checkDay(to);
    const rows = await ctx.db
      .query("dayMarks")
      .withIndex("by_dog_day", (q) => q.eq("dogId", dogId).gte("day", from).lte("day", to))
      .collect();
    await requireDogRows(ctx, dogId, rows);
    return rows.map((r) => r.day);
  },
});

export const set = mutation({
  args: { dogId: v.id("dogs"), day: v.string(), on: v.boolean() },
  handler: async (ctx, { dogId, day, on }) => {
    const { dog, userId } = await requireDog(ctx, dogId);
    checkPastDay(day);
    const existing = await ctx.db
      .query("dayMarks")
      .withIndex("by_dog_day", (q) => q.eq("dogId", dogId).eq("day", day))
      .first();
    if (on && !existing) await ctx.db.insert("dayMarks", { householdId: dog.householdId, dogId, day, byUserId: userId });
    if (!on && existing) await ctx.db.delete(existing._id);
  },
});
