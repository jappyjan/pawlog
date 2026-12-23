import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { checkAt, clean, requireDog } from "./lib";
import { trainingResult } from "./schema";

/** All commands of a dog plus every logged try (oldest first); stats are computed on the client. */
export const list = query({
  args: { dogId: v.id("dogs") },
  handler: async (ctx, { dogId }) => {
    await requireDog(ctx, dogId);
    const commands = await ctx.db
      .query("trainingCommands")
      .withIndex("by_dog", (q) => q.eq("dogId", dogId))
      .collect();
    const logs = await ctx.db
      .query("trainingLogs")
      .withIndex("by_dog_at", (q) => q.eq("dogId", dogId))
      .collect();
    return { commands, logs };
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
      notes: notes?.trim() || undefined,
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
