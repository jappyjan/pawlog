import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { EARLIEST_AT, EARLIEST_DAY } from "./limits";

type Ctx = QueryCtx | MutationCtx;

export async function requireUser(ctx: Ctx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Not signed in");
  return userId;
}

export async function getMembership(ctx: Ctx, userId: Id<"users">) {
  return await ctx.db
    .query("memberships")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
}

export async function requireHousehold(ctx: Ctx) {
  const userId = await requireUser(ctx);
  const membership = await getMembership(ctx, userId);
  if (!membership) throw new ConvexError("You are not part of a household yet");
  return { userId, householdId: membership.householdId };
}

export async function requireMember(ctx: Ctx, householdId: Id<"households">) {
  const userId = await requireUser(ctx);
  const m = await ctx.db
    .query("memberships")
    .withIndex("by_household_user", (q) => q.eq("householdId", householdId).eq("userId", userId))
    .first();
  if (!m) throw new ConvexError("Not allowed");
  return userId;
}

export async function requireDog(ctx: Ctx, dogId: Id<"dogs">) {
  const dog = await ctx.db.get(dogId);
  if (!dog) throw new ConvexError("Dog not found");
  const userId = await requireMember(ctx, dog.householdId);
  return { dog, userId };
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomCode(len = 8) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** Trim strings; turn empty strings into undefined so optional fields get cleared. */
export function clean<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string") {
      const t = v.trim();
      out[k] = t === "" ? undefined : t;
    } else out[k] = v;
  }
  return out as T;
}

/**
 * Access check for reads of per-dog rows that leaves the dog document alone when there are
 * rows, so queries over long ranges are not re-run whenever a walk starts or stops.
 */
export async function requireDogRows(ctx: Ctx, dogId: Id<"dogs">, rows: { householdId: Id<"households"> }[]) {
  if (!rows.length) return void (await requireDog(ctx, dogId));
  const { householdId } = await requireHousehold(ctx);
  if (rows.some((r) => r.householdId !== householdId)) throw new ConvexError("Not allowed");
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day "YYYY-MM-DD", and no mistyped year long ago. */
export function checkDay(day: string) {
  const at = DAY.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day || day < EARLIEST_DAY) throw new ConvexError("That date doesn't exist");
  return day;
}

/** Like checkDay, and not after today anywhere on earth. */
export function checkPastDay(day: string) {
  if (checkDay(day) > new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10)) throw new ConvexError("That date is in the future");
  return day;
}

export function bounded(text: string | undefined, max: number) {
  const t = text?.trim();
  if (t && t.length > max) throw new ConvexError("That text is too long");
  return t || undefined;
}

/**
 * A query may return no array longer than 8192 and fails beyond that. With more entries than
 * this, the oldest are left out.
 */
export const MAX_LOGS = 8000;

/** Entries found in more than one way: each once, oldest first, and in the order they were logged when that was for the same minute. */
export const oldestFirst = <T extends { _id: string; at: number; _creationTime: number }>(logs: T[]) => [...new Map(logs.map((l) => [l._id, l])).values()].sort((a, b) => a.at - b.at || a._creationTime - b._creationTime);

/** When something was logged for. A few minutes of clock skew is fine; anything later is a typo. */
export function checkAt(at: number) {
  if (!Number.isFinite(at) || at < EARLIEST_AT) throw new ConvexError("That date doesn't exist");
  return Math.min(at, Date.now() + 5 * 60_000);
}
