import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { bounded, checkDay, checkPastDay, requireDog } from "./lib";
import { trialConclusion, trialMode } from "./schema";
import { knownIngredients } from "./foods";
import { normalizeIngredients } from "./ingredients";
import { TRIAL_MAX_WEEKS } from "./limits";

const MAX_TRIALS = 100;
const MAX_REINTROS = 20;
const MAX_SLIPS = 200;

export const list = query({
  args: { dogId: v.id("dogs") },
  handler: async (ctx, { dogId }) => {
    await requireDog(ctx, dogId);
    const trials = await ctx.db
      .query("trials")
      .withIndex("by_dog", (q) => q.eq("dogId", dogId))
      .collect();
    return trials.sort((a, b) => b.start.localeCompare(a.start));
  },
});

const fields = {
  mode: trialMode,
  ingredients: v.array(v.string()),
  start: v.string(),
  weeks: v.number(),
  note: v.optional(v.string()),
};

function checkWeeks(weeks: number) {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > TRIAL_MAX_WEEKS) throw new ConvexError("Plan between 1 and 26 weeks");
  return weeks;
}

async function ingredientList(ctx: MutationCtx, householdId: Id<"households">, list: string[]) {
  const out = normalizeIngredients(list, await knownIngredients(ctx, householdId));
  if (!out.length) throw new ConvexError("Pick at least one ingredient");
  return out;
}

async function values(ctx: MutationCtx, householdId: Id<"households">, args: { mode: "only" | "avoid"; ingredients: string[]; start: string; weeks: number; note?: string }) {
  return {
    mode: args.mode,
    ingredients: await ingredientList(ctx, householdId, args.ingredients),
    start: checkPastDay(args.start),
    weeks: checkWeeks(args.weeks),
    note: bounded(args.note, 1000),
  };
}

async function own(ctx: MutationCtx, trialId: Id<"trials">) {
  const trial = await ctx.db.get(trialId);
  if (!trial) throw new ConvexError("Trial not found");
  await requireDog(ctx, trial.dogId);
  return trial;
}

async function noneActive(ctx: MutationCtx, dogId: Id<"dogs">) {
  const trials = await ctx.db
    .query("trials")
    .withIndex("by_dog", (q) => q.eq("dogId", dogId))
    .collect();
  if (trials.some((t) => t.status === "active")) throw new ConvexError("A trial is already running");
  if (trials.length >= MAX_TRIALS) throw new ConvexError("Too many entries");
}

export const create = mutation({
  args: { dogId: v.id("dogs"), ...fields },
  handler: async (ctx, { dogId, ...args }) => {
    const { dog } = await requireDog(ctx, dogId);
    await noneActive(ctx, dogId);
    return await ctx.db.insert("trials", {
      householdId: dog.householdId,
      dogId,
      ...(await values(ctx, dog.householdId, args)),
      status: "active",
      reintros: [],
      manualSlips: [],
      ignoredSlips: [],
    });
  },
});

export const update = mutation({
  args: { trialId: v.id("trials"), ...fields },
  handler: async (ctx, { trialId, ...args }) => {
    const trial = await own(ctx, trialId);
    const next = await values(ctx, trial.householdId, args);
    if (trial.endedOn && next.start > trial.endedOn) throw new ConvexError("The end is before the start");
    if (trial.reintros.some((r) => r.start < next.start) || trial.manualSlips.some((s) => s.day < next.start))
      throw new ConvexError("A slip or reintroduction is before that start");
    await ctx.db.patch(trialId, next);
  },
});

/** Add ingredients to the list without touching what someone else may be editing. */
export const allow = mutation({
  args: { trialId: v.id("trials"), ingredients: v.array(v.string()) },
  handler: async (ctx, { trialId, ingredients }) => {
    const trial = await own(ctx, trialId);
    await ctx.db.patch(trialId, { ingredients: await ingredientList(ctx, trial.householdId, [...trial.ingredients, ...ingredients]) });
  },
});

export const end = mutation({
  args: {
    trialId: v.id("trials"),
    status: v.union(v.literal("finished"), v.literal("stopped")),
    endedOn: v.string(),
    conclusion: v.optional(trialConclusion),
    endNote: v.optional(v.string()),
  },
  handler: async (ctx, { trialId, status, endedOn, conclusion, endNote }) => {
    const trial = await own(ctx, trialId);
    if (checkPastDay(endedOn) < trial.start) throw new ConvexError("The end is before the start");
    await ctx.db.patch(trialId, { status, endedOn, conclusion, endNote: bounded(endNote, 1000) });
  },
});

/** Undo an accidental finish. The conclusion and note stay, to be offered at the next one. */
export const reopen = mutation({
  args: { trialId: v.id("trials") },
  handler: async (ctx, { trialId }) => {
    const trial = await own(ctx, trialId);
    if (trial.status === "active") return;
    await noneActive(ctx, trial.dogId);
    await ctx.db.patch(trialId, { status: "active", endedOn: undefined });
  },
});

export const remove = mutation({
  args: { trialId: v.id("trials") },
  handler: async (ctx, { trialId }) => {
    await own(ctx, trialId);
    await ctx.db.delete(trialId);
  },
});

const newId = () => crypto.randomUUID();

export const addReintro = mutation({
  args: { trialId: v.id("trials"), ingredients: v.array(v.string()), start: v.string(), weeks: v.number() },
  handler: async (ctx, { trialId, ingredients, start, weeks }) => {
    const trial = await own(ctx, trialId);
    if (checkPastDay(start) < trial.start) throw new ConvexError("That is before the trial started");
    if (trial.reintros.length >= MAX_REINTROS) throw new ConvexError("Too many entries");
    const reintro = { id: newId(), ingredients: await ingredientList(ctx, trial.householdId, ingredients), start, weeks: checkWeeks(weeks) };
    await ctx.db.patch(trialId, { reintros: [...trial.reintros, reintro].sort((a, b) => a.start.localeCompare(b.start)) });
  },
});

export const removeReintro = mutation({
  args: { trialId: v.id("trials"), id: v.string() },
  handler: async (ctx, { trialId, id }) => {
    const trial = await own(ctx, trialId);
    await ctx.db.patch(trialId, { reintros: trial.reintros.filter((r) => r.id !== id) });
  },
});

export const addSlip = mutation({
  args: { trialId: v.id("trials"), day: v.string(), text: v.string() },
  handler: async (ctx, { trialId, day, text }) => {
    const trial = await own(ctx, trialId);
    const what = bounded(text, 200);
    if (!what) throw new ConvexError("Name is required");
    if (trial.manualSlips.length >= MAX_SLIPS) throw new ConvexError("Too many entries");
    if (checkDay(day) < trial.start) throw new ConvexError("That is before the trial started");
    await ctx.db.patch(trialId, { manualSlips: [...trial.manualSlips, { id: newId(), day: checkPastDay(day), text: what }] });
  },
});

export const removeSlip = mutation({
  args: { trialId: v.id("trials"), id: v.string() },
  handler: async (ctx, { trialId, id }) => {
    const trial = await own(ctx, trialId);
    await ctx.db.patch(trialId, { manualSlips: trial.manualSlips.filter((s) => s.id !== id) });
  },
});

/** Say that a logged meal was no slip (or that it was after all). */
export const ignoreSlip = mutation({
  args: { trialId: v.id("trials"), eventId: v.id("events"), ignored: v.boolean() },
  handler: async (ctx, { trialId, eventId, ignored }) => {
    const trial = await own(ctx, trialId);
    const event = await ctx.db.get(eventId);
    if (event && event.dogId !== trial.dogId) throw new ConvexError("Not allowed");
    const rest = trial.ignoredSlips.filter((id) => id !== eventId);
    if (ignored && rest.length >= MAX_SLIPS * 2) throw new ConvexError("Too many entries");
    await ctx.db.patch(trialId, { ignoredSlips: ignored ? [...rest, eventId] : rest });
  },
});
