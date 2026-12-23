import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { bounded, checkAt, clean, MAX_LOGS, oldestFirst, requireDog } from "./lib";
import { behaviourSeverity } from "./schema";

/**
 * All tracked behaviours of a dog plus every observation (oldest first); trends are computed on the client.
 * With `since` only the observations from then on, and the latest one of every active behaviour.
 */
export const list = query({
  args: { dogId: v.id("dogs"), since: v.optional(v.number()) },
  handler: async (ctx, { dogId, since }) => {
    await requireDog(ctx, dogId);
    const behaviours = await ctx.db
      .query("behaviours")
      .withIndex("by_dog", (q) => q.eq("dogId", dogId))
      .collect();
    const logs = await ctx.db
      .query("behaviourLogs")
      .withIndex("by_dog_at", (q) => (since === undefined ? q.eq("dogId", dogId) : q.eq("dogId", dogId).gte("at", since)))
      .order("desc")
      .take(MAX_LOGS);
    if (since !== undefined)
      for (const { _id, archived } of behaviours)
        if (!archived)
          logs.push(
            ...(await ctx.db
              .query("behaviourLogs")
              .withIndex("by_behaviour_at", (q) => q.eq("behaviourId", _id))
              .order("desc")
              .take(1)),
          );
    return { behaviours, logs: oldestFirst(logs) };
  },
});

const behaviourFields = {
  name: v.string(),
  notes: v.optional(v.string()),
};

export const create = mutation({
  args: { dogId: v.id("dogs"), ...behaviourFields },
  handler: async (ctx, { dogId, ...rest }) => {
    const { dog } = await requireDog(ctx, dogId);
    const fields = clean(rest);
    if (!fields.name) throw new ConvexError("Name is required");
    return await ctx.db.insert("behaviours", { ...fields, dogId, householdId: dog.householdId, archived: false });
  },
});

async function own(ctx: MutationCtx, behaviourId: Id<"behaviours">) {
  const behaviour = await ctx.db.get(behaviourId);
  if (!behaviour) throw new ConvexError("Behaviour not found");
  const { userId } = await requireDog(ctx, behaviour.dogId);
  return { behaviour, userId };
}

export const update = mutation({
  args: { behaviourId: v.id("behaviours"), ...behaviourFields },
  handler: async (ctx, { behaviourId, ...rest }) => {
    await own(ctx, behaviourId);
    const fields = clean(rest);
    if (!fields.name) throw new ConvexError("Name is required");
    await ctx.db.patch(behaviourId, fields);
  },
});

export const setArchived = mutation({
  args: { behaviourId: v.id("behaviours"), archived: v.boolean() },
  handler: async (ctx, { behaviourId, archived }) => {
    await own(ctx, behaviourId);
    await ctx.db.patch(behaviourId, { archived });
  },
});

export const remove = mutation({
  args: { behaviourId: v.id("behaviours") },
  handler: async (ctx, { behaviourId }) => {
    await own(ctx, behaviourId);
    for (const l of await ctx.db
      .query("behaviourLogs")
      .withIndex("by_behaviour_at", (q) => q.eq("behaviourId", behaviourId))
      .collect())
      await ctx.db.delete(l._id);
    await ctx.db.delete(behaviourId);
  },
});

/** Record one observation; `at` defaults to now and may be in the past (e.g. noting yesterday evening). */
export const log = mutation({
  args: {
    behaviourId: v.id("behaviours"),
    severity: behaviourSeverity,
    at: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, { behaviourId, severity, at, notes }) => {
    const { behaviour, userId } = await own(ctx, behaviourId);
    const now = Date.now();
    return await ctx.db.insert("behaviourLogs", {
      householdId: behaviour.householdId,
      dogId: behaviour.dogId,
      behaviourId,
      // A few minutes of clock skew is fine; anything later is a typo.
      at: at === undefined ? now : Math.min(at, now + 5 * 60_000),
      byUserId: userId,
      severity,
      notes: notes?.trim() || undefined,
    });
  },
});

/** Correct one observation. Who noted it, and for which behaviour, stays. */
export const updateLog = mutation({
  args: { logId: v.id("behaviourLogs"), severity: behaviourSeverity, at: v.number(), notes: v.optional(v.string()) },
  handler: async (ctx, { logId, severity, at, notes }) => {
    const entry = await ctx.db.get(logId);
    if (!entry) throw new ConvexError("Entry not found");
    await requireDog(ctx, entry.dogId);
    await ctx.db.patch(logId, { severity, at: checkAt(at), notes: bounded(notes, 1000) });
  },
});

export const removeLog = mutation({
  args: { logId: v.id("behaviourLogs") },
  handler: async (ctx, { logId }) => {
    const entry = await ctx.db.get(logId);
    if (!entry) return;
    await requireDog(ctx, entry.dogId);
    await ctx.db.delete(logId);
  },
});
