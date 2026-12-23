import { EARLIEST_AT } from "../../convex/limits";
import { fromLocalInput, toLocalInput } from "./format";

/** When something happened: some minutes ago, or at a date and time picked by hand. */
export type When = { mode: "ago"; minutes: number } | { mode: "custom"; value: string };

/** Now for a new entry; a date and time to change for one added later. */
export const firstWhen = (past?: boolean): When => (past ? customWhen(Date.now()) : { mode: "ago", minutes: 0 });
export const customWhen = (at: number): When => ({ mode: "custom", value: toLocalInput(at) });

/** NaN while the date field is empty. */
export const whenAt = (w: When) => (w.mode === "ago" ? Date.now() - w.minutes * 60_000 : fromLocalInput(w.value));

/** Why nothing can be logged for a time, to be translated; null when it can. The server would silently move a time ahead to now. */
export const whenProblem = (at: number, now = Date.now()) =>
  !Number.isFinite(at) ? "log.pickTime" : at < EARLIEST_AT ? "errors.server.badDate" : at > now ? "errors.server.futureDate" : null;
