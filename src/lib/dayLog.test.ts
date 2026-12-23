import { beforeAll, describe, expect, it } from "vitest";
import { addedTryAt, historyDays, nextLocalDay, onDay, sessions, startOfLocalDay } from "./dayLog";

beforeAll(() => {
  process.env.TZ = "Europe/Berlin";
});

const at = (s: string) => new Date(s).getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("local days", () => {
  it("are 23 and 25 hours long when the clocks change", () => {
    const march = at("2026-03-29T00:00");
    const october = at("2026-10-25T00:00");
    expect(nextLocalDay(march) - march).toBe(23 * HOUR);
    expect(nextLocalDay(october) - october).toBe(25 * HOUR);
    expect(nextLocalDay(at("2026-06-10T14:00"))).toBe(at("2026-06-11T00:00"));
  });

  it("start at midnight again after one that began at one o'clock", () => {
    process.env.TZ = "America/Santiago";
    expect(nextLocalDay(at("2026-09-06T01:00"))).toBe(at("2026-09-07T00:00"));
    process.env.TZ = "Europe/Berlin";
  });

  it("hold their late entries, and none of the next day", () => {
    const late = { at: at("2026-10-25T23:30") };
    const next = { at: at("2026-03-30T00:10") };
    expect(onDay([late], at("2026-10-25T00:00"))).toEqual([late]);
    expect(onDay([late], at("2026-10-26T00:00"))).toEqual([]);
    expect(onDay([next], at("2026-03-29T00:00"))).toEqual([]);
    expect(onDay([next], at("2026-03-30T00:00"))).toEqual([next]);
  });
});

describe("training sessions", () => {
  const t0 = at("2026-06-10T10:00");
  const sit = (min: number) => ({ commandId: "sit", at: t0 + min * MIN });
  const down = (min: number) => ({ commandId: "down", at: t0 + min * MIN });

  it("chain tries that follow each other within the hour", () => {
    // 100 minutes in all, but never an hour apart.
    expect(sessions([sit(0), sit(50), sit(100)])).toEqual([{ at: t0 + 100 * MIN, tries: [sit(0), sit(50), sit(100)] }]);
  });

  it("start anew after an hour", () => {
    expect(sessions([sit(0), sit(60)]).map((s) => s.tries.length)).toEqual([1, 1]);
    expect(sessions([sit(0), sit(59)]).map((s) => s.tries.length)).toEqual([2]);
  });

  it("keep commands apart, also when practised in turns", () => {
    const s = sessions([sit(0), down(5), sit(10), down(15)]);
    expect(s.map((x) => [x.tries[0].commandId, x.tries.length])).toEqual([["sit", 2], ["down", 2]]);
  });

  it("do not depend on the order of the list", () => {
    expect(sessions([sit(10), sit(0)])[0].tries).toEqual([sit(0), sit(10)]);
    expect(sessions([])).toEqual([]);
  });

  it("take an added try now while practising, else at the time of the last one", () => {
    expect(addedTryAt(t0, t0 + 59 * MIN)).toBe(t0 + 59 * MIN);
    expect(addedTryAt(t0, t0 + 60 * MIN)).toBe(t0);
    expect(addedTryAt(t0, t0 + 48 * HOUR)).toBe(t0);
  });
});

describe("the days of the history", () => {
  const e = (s: string) => ({ at: at(s) });
  const days = (list: ReturnType<typeof historyDays>) => list.map((d) => [new Date(d.day).getDate(), d.events.length, d.behaviour.length, d.training.length, d.complete]);

  it("include those with only a rating or a try", () => {
    const list = historyDays({ events: [e("2026-06-10T08:00")], behaviour: [e("2026-06-12T21:00")], training: [e("2026-06-08T16:00")], exhausted: true });
    expect(days(list)).toEqual([
      [12, 0, 1, 0, true],
      [10, 1, 0, 0, true],
      [8, 0, 0, 1, true],
    ]);
  });

  it("stop at the oldest loaded event while more can be loaded, and gain the rest without repeating a day", () => {
    const behaviour = ["2026-06-07T21:00", "2026-06-09T21:00", "2026-06-10T21:00", "2026-06-11T21:00"].map(e);
    const all = ["2026-06-12T08:00", "2026-06-10T18:00", "2026-06-10T08:00", "2026-06-08T08:00"].map(e);
    const first = historyDays({ events: all.slice(0, 2), behaviour, training: [], exhausted: false });
    expect(days(first)).toEqual([
      [12, 1, 0, 0, true],
      [11, 0, 1, 0, true],
      [10, 1, 1, 0, false],
    ]);
    const second = historyDays({ events: all, behaviour, training: [], exhausted: true });
    expect(days(second)).toEqual([
      [12, 1, 0, 0, true],
      [11, 0, 1, 0, true],
      [10, 2, 1, 0, true],
      [9, 0, 1, 0, true],
      [8, 1, 0, 0, true],
      [7, 0, 1, 0, true],
    ]);
  });

  it("wait for the first page of events", () => {
    expect(historyDays({ events: [], behaviour: [e("2026-06-10T21:00")], training: [], exhausted: false })).toEqual([]);
    expect(historyDays({ events: [], behaviour: [e("2026-06-10T21:00")], training: [], exhausted: true })).toHaveLength(1);
  });

  it("keep the evening of a long day on that day", () => {
    const list = historyDays({ events: [e("2026-10-25T06:00")], behaviour: [e("2026-10-25T23:30")], training: [], exhausted: true });
    expect(list).toHaveLength(1);
    expect(startOfLocalDay(list[0].behaviour[0].at)).toBe(at("2026-10-25T00:00"));
  });
});
