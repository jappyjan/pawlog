/** The app asks how the watched behaviours were, instead of waiting for someone to think of rating them. */
import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { askSettingOf, ASK_TIMES, dayBounds, dayIn, isDue, pickBehaviours, questionText } from "./asking";
import { requireDog } from "./lib";
import { askEvery } from "./schema";

const latestOf = (ctx: QueryCtx, dogId: Id<"dogs">) =>
  ctx.db
    .query("behaviourQuestions")
    .withIndex("by_dog", (q) => q.eq("dogId", dogId))
    .first();

/** Runs every quarter of an hour. Each dog gets its own transaction. `now` is only given when run by hand. */
export const askAll = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, { now = Date.now() }) => {
    for await (const { _id, timezone } of ctx.db.query("households")) {
      // Nobody's evening is known yet; the first device to open the app sets it.
      if (!timezone) continue;
      const dogs = await ctx.db
        .query("dogs")
        .withIndex("by_household", (q) => q.eq("householdId", _id))
        .collect();
      for (const dog of dogs) if (isDue(askSettingOf(dog), timezone, undefined, now)) await ctx.scheduler.runAfter(0, internal.questions.ask, { dogId: dog._id, now });
    }
  },
});

/** Asks about one dog if a question is due. Running twice asks once: the second run finds the first one's question. */
export const ask = internalMutation({
  args: { dogId: v.id("dogs"), now: v.number() },
  handler: async (ctx, { dogId, now }) => {
    const dog = await ctx.db.get(dogId);
    const timezone = dog && (await ctx.db.get(dog.householdId))?.timezone;
    if (!dog || !timezone) return;
    const last = await latestOf(ctx, dogId);
    if (!isDue(askSettingOf(dog), timezone, last?.day, now)) return;

    const watched = (
      await ctx.db
        .query("behaviours")
        .withIndex("by_dog", (q) => q.eq("dogId", dogId))
        .collect()
    ).filter((b) => !b.archived);
    const day = dayIn(now, timezone);
    const askedOn = new Map(last?.askedOn.map((a) => [a.behaviourId, a.day]));
    const candidates = await Promise.all(
      watched.map(async ({ _id }) => {
        const rating = await ctx.db
          .query("behaviourLogs")
          .withIndex("by_behaviour_at", (q) => q.eq("behaviourId", _id))
          .order("desc")
          .first();
        return { id: _id, ratedOn: rating ? dayIn(rating.at, timezone) : undefined, askedOn: askedOn.get(_id) };
      }),
    );
    const behaviourIds = pickBehaviours(candidates, last?.day, day);
    if (!behaviourIds.length) return;

    for (const id of behaviourIds) askedOn.set(id, day);
    if (last) await ctx.db.delete(last._id);
    await ctx.db.insert("behaviourQuestions", {
      householdId: dog.householdId,
      dogId,
      day,
      at: now,
      timezone,
      behaviourIds,
      askedOn: watched.flatMap(({ _id }) => (askedOn.has(_id) ? [{ behaviourId: _id, day: askedOn.get(_id)! }] : [])),
      unsure: [],
    });
    await ctx.scheduler.runAfter(0, internal.push.sendToHousehold, {
      householdId: dog.householdId,
      onlyQuestions: true,
      title: "🐾 " + dog.name,
      body: questionText(behaviourIds.map((id) => watched.find((b) => b._id === id)!.name)),
      url: `/?ask=${dogId}`,
      tag: `behaviour-${dogId}`,
      // It says "today".
      expiresAt: dayBounds(day, timezone).to,
    });
  },
});

/**
 * The dog's latest question with what became of each behaviour, or null. Whether it is still
 * open depends on the clock, so the client decides that (see askedDay).
 */
export const latest = query({
  args: { dogId: v.id("dogs") },
  handler: async (ctx, { dogId }) => {
    const { dog, userId } = await requireDog(ctx, dogId);
    const question = await latestOf(ctx, dogId);
    if (!question || askSettingOf(dog).every === 0) return null;
    const { _id, day, at, timezone, behaviourIds, unsure } = question;
    const { from, to } = dayBounds(day, timezone);
    const rows = await Promise.all(
      behaviourIds.map(async (behaviourId) => {
        const behaviour = await ctx.db.get(behaviourId);
        if (!behaviour || behaviour.archived) return null;
        const rating = await ctx.db
          .query("behaviourLogs")
          .withIndex("by_behaviour_at", (q) => q.eq("behaviourId", behaviourId).gte("at", from).lt("at", to))
          .order("desc")
          .first();
        return {
          _id: behaviourId,
          name: behaviour.name,
          severity: rating?.severity ?? null,
          /** Whether the person asking for this said so; the others may know. */
          unsure: unsure.some((u) => u.userId === userId && u.behaviourId === behaviourId),
        };
      }),
    );
    return { _id, day, at, timezone, behaviours: rows.filter((r) => r !== null) };
  },
});

/** "Don't know", or taking that back. Only for oneself, and no rating. */
export const setUnsure = mutation({
  args: { questionId: v.id("behaviourQuestions"), behaviourId: v.id("behaviours"), unsure: v.boolean() },
  handler: async (ctx, { questionId, behaviourId, unsure }) => {
    const question = await ctx.db.get(questionId);
    if (!question) throw new ConvexError("Entry not found");
    const { userId } = await requireDog(ctx, question.dogId);
    if (!question.behaviourIds.includes(behaviourId)) throw new ConvexError("Behaviour not found");
    const others = question.unsure.filter((u) => u.userId !== userId || u.behaviourId !== behaviourId);
    await ctx.db.patch(questionId, { unsure: unsure ? [...others, { userId, behaviourId }] : others });
  },
});

/** How often and when to ask about this dog, for the whole household. */
export const setSchedule = mutation({
  args: { dogId: v.id("dogs"), every: askEvery, time: v.string() },
  handler: async (ctx, { dogId, every, time }) => {
    await requireDog(ctx, dogId);
    if (!ASK_TIMES.includes(time)) throw new ConvexError("Pick a time");
    await ctx.db.patch(dogId, { ask: { every, time } });
  },
});
