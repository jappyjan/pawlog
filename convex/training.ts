import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { bounded, checkAt, clean, MAX_LOGS, oldestFirst, requireDog } from "./lib";
import { trainingResult } from "./schema";

/** So many of the latest tries of a command are shown where it is logged. */
const RECENT_TRIES = 5;

/**
 * All commands of a dog plus every logged try (oldest first); stats are computed on the client.
 * With `since` only the tries from then on, and the latest few of every active command.
 */
export const list = query({
  args: { dogId: v.id("dogs"), since: v.optional(v.number()) },
  handler: async (ctx, { dogId, since }) => {
    await requireDog(ctx, dogId);
    const commands = await ctx.db
      .query("trainingCommands")
      .withIndex("by_dog", (q) => q.eq("dogId", dogId))
      .collect();
    const logs = await ctx.db
      .query("trainingLogs")
      .withIndex("by_dog_at", (q) => (since === undefined ? q.eq("dogId", dogId) : q.eq("dogId", dogId).gte("at", since)))
      .order("desc")
      .take(MAX_LOGS);
    if (since !== undefined)
      for (const { _id, archived } of commands)
        if (!archived)
          logs.push(
            ...(await ctx.db
              .query("trainingLogs")
              .withIndex("by_command_at", (q) => q.eq("commandId", _id))
              .order("desc")
              .take(RECENT_TRIES)),
          );
    return { commands, logs: oldestFirst(logs) };
  },
});

const commandFields = {
  name: v.string(),
  cue: v.optional(v.string()),
  notes: v.optional(v.string()),
};

export const create = mutation({
  args: { dogId: v.id("dogs"), ...commandFields },
  handler: async (ctx, { dogId, ...rest }) => {
    const { dog } = await requireDog(ctx, dogId);
    const fields = clean(rest);
    if (!fields.name) throw new ConvexError("Name is required");
    return await ctx.db.insert("trainingCommands", { ...fields, dogId, householdId: dog.householdId, archived: false });
  },
});

async function own(ctx: MutationCtx, commandId: Id<"trainingCommands">) {
  const command = await ctx.db.get(commandId);
  if (!command) throw new ConvexError("Command not found");
  const { userId } = await requireDog(ctx, command.dogId);
  return { command, userId };
}

export const update = mutation({
  args: { commandId: v.id("trainingCommands"), ...commandFields },
  handler: async (ctx, { commandId, ...rest }) => {
    await own(ctx, commandId);
    const fields = clean(rest);
    if (!fields.name) throw new ConvexError("Name is required");
    await ctx.db.patch(commandId, fields);
  },
});

export const setArchived = mutation({
  args: { commandId: v.id("trainingCommands"), archived: v.boolean() },
  handler: async (ctx, { commandId, archived }) => {
    await own(ctx, commandId);
    await ctx.db.patch(commandId, { archived });
  },
});

export const remove = mutation({
  args: { commandId: v.id("trainingCommands") },
  handler: async (ctx, { commandId }) => {
    await own(ctx, commandId);
    for (const l of await ctx.db
      .query("trainingLogs")
      .withIndex("by_command_at", (q) => q.eq("commandId", commandId))
      .collect())
      await ctx.db.delete(l._id);
    await ctx.db.delete(commandId);
  },
});

/** Log one try of a command; `at` defaults to now and may be in the past. */
export const log = mutation({
  args: { commandId: v.id("trainingCommands"), result: trainingResult, at: v.optional(v.number()), notes: v.optional(v.string()) },
  handler: async (ctx, { commandId, result, at, notes }) => {
    const { command, userId } = await own(ctx, commandId);
    return await ctx.db.insert("trainingLogs", {
      householdId: command.householdId,
      dogId: command.dogId,
      commandId,
      at: at === undefined ? Date.now() : checkAt(at),
      byUserId: userId,
      result,
      notes: bounded(notes, 1000),
    });
  },
});

export const removeLog = mutation({
  args: { logId: v.id("trainingLogs") },
  handler: async (ctx, { logId }) => {
    const entry = await ctx.db.get(logId);
    if (!entry) return;
    await requireDog(ctx, entry.dogId);
    await ctx.db.delete(logId);
  },
});
