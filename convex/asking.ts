/** When the app asks about a dog's behaviours, and about which. Pure, so shared with the client and tested there. */
import { TZDate } from "@date-fns/tz";

/** Days from one question to the next; 0 = never ask. */
export type AskEvery = 0 | 1 | 2 | 3;
export type AskSetting = { every: AskEvery; /** "HH:MM" on the household's clock */ time: string };

/** For dogs whose household never chose. Evening, because the question is about the whole day. */
export const DEFAULT_ASK: AskSetting = { every: 2, time: "19:30" };
/** Not less often: Health needs about 7 rated days in 4 weeks for a comparison. */
export const ASK_CHOICES: AskEvery[] = [1, 2, 3, 0];
/** Times are in steps of this, and the server looks as often (see crons.ts). */
export const ASK_STEP_MINUTES = 15;
export const MAX_ASKED = 3;
/** A missed question may still come this much later, otherwise not on that day. */
export const LATEST_MS = 2 * 3_600_000;

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

export const askSettingOf = (dog: { ask?: AskSetting }) => dog.ask ?? DEFAULT_ASK;

export const ASK_TIMES = Array.from({ length: (24 * 60) / ASK_STEP_MINUTES }, (_, i) => `${pad(Math.floor((i * ASK_STEP_MINUTES) / 60))}:${pad((i * ASK_STEP_MINUTES) % 60)}`);

/** The calendar day "YYYY-MM-DD" an instant falls on in a timezone. */
export function dayIn(ts: number, timezone: string) {
  const d = new TZDate(ts, timezone);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const instant = (day: string, plusDays: number, hour: number, minute: number, timezone: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new TZDate(y, m - 1, d + plusDays, hour, minute, 0, 0, timezone).getTime();
};

/** The day as [from, to); 23 or 25 hours long when the clocks change. */
export const dayBounds = (day: string, timezone: string) => ({ from: instant(day, 0, 0, 0, timezone), to: instant(day, 1, 0, 0, timezone) });

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** Whether a question may be asked right now. `lastDay` is the day of the one before. */
export function isDue({ every, time }: AskSetting, timezone: string, lastDay: string | undefined, now: number) {
  if (every === 0) return false;
  const day = dayIn(now, timezone);
  const [hour, minute] = time.split(":").map(Number);
  const late = now - instant(day, 0, hour, minute, timezone);
  return late >= 0 && late <= LATEST_MS && (lastDay === undefined || daysBetween(lastDay, day) >= every);
}

export type Candidate<Id> = { id: Id; /** Day of the latest rating. */ ratedOn?: string; /** Day it was last asked about. */ askedOn?: string; /** Place among those asked before, longest ago first. */ turn?: number };

/**
 * What to ask about on `day`: nothing already rated that day; never rated first, then longest unrated.
 * Having been asked counts as a turn even when nobody answered, and what the last question
 * (of `lastDay`) got no answer to goes to the end, so ignored ones cannot keep out the others.
 */
export function pickBehaviours<Id>(candidates: Candidate<Id>[], lastDay: string | undefined, day: string): Id[] {
  const ignored = (c: Candidate<Id>) => lastDay !== undefined && c.askedOn === lastDay && (c.ratedOn ?? "") < lastDay;
  const lastTurn = (c: Candidate<Id>) => [c.ratedOn ?? "", c.askedOn ?? ""].sort()[1];
  return candidates
    .filter((c) => (c.ratedOn ?? "") < day)
    .sort((a, b) => Number(ignored(a)) - Number(ignored(b)) || lastTurn(a).localeCompare(lastTurn(b)) || (a.ratedOn ?? "").localeCompare(b.ratedOn ?? "") || (a.turn ?? -1) - (b.turn ?? -1))
    .slice(0, MAX_ASKED)
    .map((c) => c.id);
}

export type Turn<Id> = { behaviourId: Id; day: string };

/** Who was asked about when, longest ago first: days alone cannot tell apart those of one question. */
export const afterAsking = <Id>(turns: Turn<Id>[], asked: Id[], day: string): Turn<Id>[] => [...turns.filter((t) => !asked.includes(t.behaviourId)), ...asked.map((behaviourId) => ({ behaviourId, day }))];

export type AskedDay = { /** Day the question is about. */ day: string; /** When it was asked. */ at: number; timezone: string };

/** Which day the question is about, seen from now; null once it is no longer open. It stays open until the end of the next day. */
export function askedDay({ day, timezone }: AskedDay, now: number): "today" | "yesterday" | null {
  const age = daysBetween(day, dayIn(now, timezone));
  return age === 0 ? "today" : age === 1 ? "yesterday" : null;
}

/** What became of a question for one person: "over" also when nothing is left to ask about. */
export function questionState(day: ReturnType<typeof askedDay>, rows: { severity: number | null; unsure: boolean }[]) {
  if (!day || !rows.length) return "over";
  if (rows.some((r) => r.severity === null && !r.unsure)) return "open";
  return rows.some((r) => r.severity !== null) ? "answered" : "skipped";
}

/** When an answer given now counts for: always on the asked day. */
export const answerAt = (q: AskedDay, now: number) => (askedDay(q, now) === "today" ? now : q.at);

const MAX_NAME = 60;
/** By character: half an emoji is no valid text, and Convex refuses it. */
const crop = (name: string) => {
  const chars = [...name];
  return chars.length > MAX_NAME ? `${chars.slice(0, MAX_NAME - 1).join("").trimEnd()}…` : name;
};
/** English writes "paw licking" within a sentence; German nouns keep their capital, and so does "BARF". */
const within = (name: string) => (/^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
const list = (names: string[], and: string) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} ${and} ${names.at(-1)}` : names[0]);

/** The notification's text in every language. */
export function questionText(names: string[]) {
  const short = names.map(crop);
  if (short.length === 1) return { en: `How was ${within(short[0])} today?`, de: `Wie war ${short[0]} heute?` };
  return {
    en: `How was it today? ${list([short[0], ...short.slice(1).map(within)], "and")}`,
    de: `Wie war es heute? ${list(short, "und")}`,
  };
}
