import { expect, test } from "vitest";
import { afterAsking, answerAt, askedDay, askSettingOf, ASK_TIMES, dayBounds, dayIn, DEFAULT_ASK, isDue, LATEST_MS, pickBehaviours, questionState, questionText, type AskSetting, type Candidate, type Turn } from "../../convex/asking";

const TZ = "Europe/Berlin";
const at = (iso: string) => Date.parse(iso);
const MIN = 60_000;
/** The runs of a day: every quarter of an hour in UTC. */
const runs = (from: string, hours: number) => Array.from({ length: hours * 4 }, (_, i) => at(from) + i * 15 * MIN);

test("without a choice a dog is asked about every second day at half past seven", () => {
  expect(askSettingOf({})).toEqual({ every: 2, time: "19:30" });
  expect(askSettingOf({ ask: { every: 0, time: "08:00" } }).every).toBe(0);
  expect(ASK_TIMES).toHaveLength(96);
  expect([ASK_TIMES[0], ASK_TIMES[78], ASK_TIMES[95]]).toEqual(["00:00", "19:30", "23:45"]);
});

test("a question is due from its time on, up to two hours late", () => {
  const due = at("2026-06-10T19:30:00+02:00");
  const is = (now: number, last?: string) => isDue(DEFAULT_ASK, TZ, last, now);
  expect(is(due - 1)).toBe(false);
  expect(is(due)).toBe(true);
  expect(LATEST_MS).toBe(120 * MIN);
  expect(is(due + LATEST_MS)).toBe(true);
  expect(is(due + LATEST_MS + 1)).toBe(false);
  expect(isDue({ every: 0, time: "19:30" }, TZ, undefined, due)).toBe(false);
});

test("the next question comes the chosen number of days later, never twice on a day", () => {
  const now = at("2026-06-10T19:45:00+02:00");
  const is = (every: AskSetting["every"], last: string) => isDue({ every, time: "19:30" }, TZ, last, now);
  expect([1, 2, 3].map((e) => is(e as 1, "2026-06-10"))).toEqual([false, false, false]);
  expect([1, 2, 3].map((e) => is(e as 1, "2026-06-09"))).toEqual([true, false, false]);
  expect([1, 2, 3].map((e) => is(e as 1, "2026-06-08"))).toEqual([true, true, false]);
  expect([1, 2, 3].map((e) => is(e as 1, "2026-06-07"))).toEqual([true, true, true]);
  expect(isDue(DEFAULT_ASK, TZ, "2026-02-27", at("2026-03-01T19:30:00+01:00"))).toBe(true);
});

test("a late time is not asked after midnight", () => {
  const late: AskSetting = { every: 1, time: "23:45" };
  expect(isDue(late, TZ, undefined, at("2026-06-10T23:45:00+02:00"))).toBe(true);
  expect(isDue(late, TZ, undefined, at("2026-06-11T00:00:00+02:00"))).toBe(false);
});

test("the time is the household's when the clocks change, and it is asked once", () => {
  for (const [day, offset] of [["2026-03-28", "+01:00"], ["2026-03-29", "+02:00"], ["2026-10-24", "+02:00"], ["2026-10-25", "+01:00"]]) {
    const first = runs(`${day}T00:00:00${offset}`, 24).find((now) => isDue(DEFAULT_ASK, TZ, undefined, now));
    expect(first).toBe(at(`${day}T19:30:00${offset}`));
  }
  // 02:30 is skipped in March and comes twice in October.
  for (const day of ["2026-03-29", "2026-10-25"]) {
    let last: string | undefined;
    let asked = 0;
    for (const now of runs(`${day}T00:00:00Z`, 20)) if (isDue({ every: 1, time: "02:30" }, TZ, last, now)) [last, asked] = [dayIn(now, TZ), asked + 1];
    expect(asked, day).toBe(1);
  }
  expect(dayBounds("2026-03-29", TZ)).toEqual({ from: at("2026-03-28T23:00:00Z"), to: at("2026-03-29T22:00:00Z") });
  const hours = (day: string) => (dayBounds(day, TZ).to - dayBounds(day, TZ).from) / 3_600_000;
  expect([hours("2026-03-29"), hours("2026-10-25"), hours("2026-12-31")]).toEqual([23, 25, 24]);
});

const pick = (all: Candidate<string>[], last?: string) => pickBehaviours(all, last, "2026-06-10").join("");

test("never rated comes first, then longest unrated, and nothing rated today", () => {
  const all = [{ id: "a", ratedOn: "2026-06-08" }, { id: "b", ratedOn: "2026-06-01" }, { id: "c" }, { id: "d", ratedOn: "2026-06-05" }, { id: "e", ratedOn: "2026-06-10" }];
  expect(pick(all)).toBe("cbd");
  expect(pick([all[4]])).toBe("");
  expect(pick([])).toBe("");
});

test("what was ignored last time goes behind what was not, and is still asked when there is room", () => {
  const all = [{ id: "a", askedOn: "2026-06-08" }, { id: "b", ratedOn: "2026-06-08", askedOn: "2026-06-08" }, { id: "c", ratedOn: "2026-06-07" }];
  expect(pick(all, "2026-06-08")).toBe("cba");
  // Rated and asked equally long ago: the one that got no answer is unrated for longer.
  expect(pick([{ id: "a", ratedOn: "2026-06-05" }, { id: "b", askedOn: "2026-06-05" }], "2026-06-08")).toBe("ba");
});

/** Plays questions every day and counts how often each behaviour was asked about. */
function play(ids: string[], answers: (id: string) => boolean, days = 24) {
  const state = new Map(ids.map((id) => [id, { id } as Candidate<string>]));
  const counts = Object.fromEntries(ids.map((id) => [id, 0]));
  let last: string | undefined;
  let turns: Turn<string>[] = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10);
    const picked = pickBehaviours([...state.values()].map((c) => ({ ...c, turn: turns.findIndex((x) => x.behaviourId === c.id) })), last, day);
    turns = afterAsking(turns, picked, day);
    for (const id of picked) {
      counts[id]++;
      const c = state.get(id)!;
      c.askedOn = day;
      if (answers(id)) c.ratedOn = day;
    }
    last = day;
  }
  return counts;
}

test("more than three take turns, answered or not", () => {
  const ids = [..."abcdefghi"];
  for (const answers of [() => true, () => false, (id: string) => id < "c", (id: string) => id !== "a"]) {
    const counts = Object.values(play(ids, answers));
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...counts)).toBeLessThanOrEqual(10);
  }
  // Nobody is favoured when all are answered.
  for (const ids of ["abcd", "abcde", "abcdefg"]) for (const days of [14, 24]) {
    const counts = Object.values(play([...ids], () => true, days));
    expect(Math.max(...counts) - Math.min(...counts), `${ids}, ${days} questions`).toBeLessThanOrEqual(1);
  }
  const four = play([..."abcd"], (id) => id !== "a");
  expect(four.a).toBeGreaterThanOrEqual(8);
});

test("a question is open until the end of the next day, and answers count for its day", () => {
  const q = { day: "2026-06-10", at: at("2026-06-10T19:30:00+02:00"), timezone: TZ };
  const evening = at("2026-06-10T23:59:00+02:00");
  expect(askedDay(q, evening)).toBe("today");
  expect(answerAt(q, evening)).toBe(evening);
  for (const next of ["2026-06-11T00:00:00+02:00", "2026-06-11T23:59:59+02:00"]) {
    expect(askedDay(q, at(next))).toBe("yesterday");
    expect(answerAt(q, at(next))).toBe(q.at);
  }
  expect(askedDay(q, at("2026-06-12T00:00:00+02:00"))).toBeNull();
  expect(askedDay({ ...q, day: "2026-12-31" }, at("2027-01-01T10:00:00+01:00"))).toBe("yesterday");
});

test("a question is open until everything in it is handled", () => {
  const [open, mild, unsure] = [{ severity: null, unsure: false }, { severity: 0, unsure: false }, { severity: null, unsure: true }];
  expect(questionState("today", [mild, unsure, open])).toBe("open");
  expect(questionState("yesterday", [unsure, mild])).toBe("answered");
  expect(questionState("today", [unsure, unsure])).toBe("skipped");
  expect(questionState("today", [])).toBe("over");
  expect(questionState(null, [open])).toBe("over");
});

test("names keep their capitals where they need them, and are cut between characters", () => {
  expect(questionText(["BARF"]).en).toBe("How was BARF today?");
  expect(questionText(["Übermäßiges Lecken"]).en).toBe("How was übermäßiges Lecken today?");
  expect(questionText(["x".repeat(60)]).de).toBe(`Wie war ${"x".repeat(60)} heute?`);
  expect(questionText(["x".repeat(61)]).de).toBe(`Wie war ${"x".repeat(59)}… heute?`);
  const cut = questionText(["x".repeat(58) + "🐶 at night"]);
  expect(cut.en).toBe(`How was ${"x".repeat(58)}🐶… today?`);
});

test("the notification reads well for one, two and three behaviours", () => {
  expect(questionText(["Paw licking"])).toEqual({ en: "How was paw licking today?", de: "Wie war Paw licking heute?" });
  expect(questionText(["Pfoten lecken"]).de).toBe("Wie war Pfoten lecken heute?");
  expect(questionText(["Paw licking", "Scratching"]).en).toBe("How was it today? Paw licking and scratching");
  expect(questionText(["Paw licking", "Scratching", "Head shaking"]).en).toBe("How was it today? Paw licking, scratching and head shaking");
  expect(questionText(["Pfoten lecken", "Kratzen", "Kopfschütteln"]).de).toBe("Wie war es heute? Pfoten lecken, Kratzen und Kopfschütteln");
  expect(questionText(["x".repeat(500)]).en.length).toBeLessThan(90);
});
