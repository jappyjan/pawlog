import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { requireDog, requireDogRows } from "./lib";
import { EARLIEST_AT } from "./limits";
import type { Doc } from "./_generated/dataModel";

/** Only what the analysis reads, to keep the answer small. */
function slim(e: Doc<"events">) {
  return {
    id: e._id as string,
    type: e.type,
    at: e.at,
    durationMin: e.durationMin,
    pee: e.pee,
    poop: e.poop,
    stoolScore: e.stoolScore,
    stoolColor: e.stoolColor,
    stoolFlags: e.stoolFlags,
    poopQuality: e.poopQuality,
    mealKind: e.mealKind,
    mealName: e.mealName,
    items: e.items,
    kcal: e.kcal,
    appetite: e.appetite,
    weightKg: e.weightKg,
    vitals: e.vitals,
    medicationId: e.medicationId as string | undefined,
    // Free text only where the long-term views show it.
    notes: e.type === "vet" || e.type === "symptom" ? e.notes : undefined,
  };
}

/**
 * Everything logged for a dog in one UTC month ("YYYY-MM"). Months keep each read bounded
 * and let past months stay cached; the client sorts entries into household days. Reads no
 * foods and not the dog document, so tagging a food or starting a walk does not re-run it.
 */
export const month = query({
  args: { dogId: v.id("dogs"), month: v.string() },
  handler: async (ctx, { dogId, month }) => {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
    if (!match) throw new ConvexError("That date doesn't exist");
    const from = Date.UTC(Number(match[1]), Number(match[2]) - 1, 1);
    const to = Date.UTC(Number(match[1]), Number(match[2]), 1);
    // collect() fails loudly at Convex's limits instead of cutting rows off.
    const events = await ctx.db
      .query("events")
      .withIndex("by_dog_at", (q) => q.eq("dogId", dogId).gte("at", from).lt("at", to))
      .collect();
    const logs = await ctx.db
      .query("behaviourLogs")
      .withIndex("by_dog_at", (q) => q.eq("dogId", dogId).gte("at", from).lt("at", to))
      .collect();
    await requireDogRows(ctx, dogId, [...events, ...logs]);
    return {
      events: events.map(slim),
      behaviourLogs: logs.map((l) => ({ behaviourId: l.behaviourId as string, at: l.at, severity: l.severity })),
    };
  },
});

/** The small per-dog lists the long-term views need next to the months. */
export const overview = query({
  args: { dogId: v.id("dogs") },
  handler: async (ctx, { dogId }) => {
    await requireDog(ctx, dogId);
    const behaviours = await ctx.db
      .query("behaviours")
      .withIndex("by_dog", (q) => q.eq("dogId", dogId))
      .collect();
    const medications = await ctx.db
      .query("medications")
      .withIndex("by_dog", (q) => q.eq("dogId", dogId))
      .collect();
    const meds = await Promise.all(
      medications.map(async (m) => {
        const first = m.startedOn
          ? null
          : await ctx.db
              .query("events")
              .withIndex("by_medication_at", (q) => q.eq("medicationId", m._id).gte("at", EARLIEST_AT))
              .filter((q) => q.eq(q.field("dogId"), dogId))
              .first();
        return {
          id: m._id as string,
          name: m.name,
          dosage: m.dosage,
          active: m.active,
          startedOn: m.startedOn,
          endsOn: m.endsOn,
          pauses: m.pauses,
          createdAt: m._creationTime,
          firstDoseAt: first?.at ?? null,
        };
      }),
    );
    return { behaviours, medications: meds };
  },
});

/** When the dog's log begins, for the "all" range. Entries with a mistyped year long ago don't count. */
export const firstEntry = query({
  args: { dogId: v.id("dogs") },
  handler: async (ctx, { dogId }) => {
    await requireDog(ctx, dogId);
    const event = await ctx.db
      .query("events")
      .withIndex("by_dog_at", (q) => q.eq("dogId", dogId).gte("at", EARLIEST_AT))
      .first();
    const log = await ctx.db
      .query("behaviourLogs")
      .withIndex("by_dog_at", (q) => q.eq("dogId", dogId).gte("at", EARLIEST_AT))
      .first();
    const ats = [event?.at, log?.at].filter((x) => x !== undefined);
    return ats.length ? Math.min(...ats) : null;
  },
});
