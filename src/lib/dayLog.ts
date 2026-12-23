/** A day of the log on this device's calendar: events with behaviour ratings and training among them. */

type At = { at: number };

export function startOfLocalDay(ts = Date.now()) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** When the day after starts. Days are 23 or 25 hours long when the clocks change. */
export function nextLocalDay(ts: number) {
  const d = new Date(startOfLocalDay(ts));
  d.setDate(d.getDate() + 1);
  // Where the clocks change at midnight, this day started at one.
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Tries of one command closer together than this are one session. */
export const SESSION_GAP = 3_600_000;

export type Session<T> = { /** The latest try. */ at: number; tries: T[] };

/** Every command's tries as sessions, so ten calls are not ten rows. A try less than an hour after the one before joins it. */
export function sessions<T extends At & { commandId: string }>(logs: T[]): Session<T>[] {
  const out: Session<T>[] = [];
  const open = new Map<string, Session<T>>();
  for (const l of [...logs].sort((a, b) => a.at - b.at)) {
    const s = open.get(l.commandId);
    if (s && l.at - s.at < SESSION_GAP) {
      s.tries.push(l);
      s.at = l.at;
    } else {
      const started = { at: l.at, tries: [l] };
      open.set(l.commandId, started);
      out.push(started);
    }
  }
  return out;
}

/** The time a try added to a session gets: now while practising, the time of its last try afterwards. */
export const addedTryAt = (last: number, now: number) => (now - last < SESSION_GAP ? now : last);

export type LogDay<E, B, T> = {
  /** Start of the local day. */
  day: number;
  /** In the order they came. */
  events: E[];
  behaviour: B[];
  training: T[];
  /** Nothing of this day can still be missing. */
  complete: boolean;
};

/**
 * The days of the history, newest first. Events arrive in pages, newest first, while the
 * other two are all there from the start: until the last page has arrived (`exhausted`), a
 * day before the oldest loaded event is held back, because its events would be missing.
 */
export function historyDays<E extends At, B extends At, T extends At>({ events, behaviour, training, exhausted }: { events: E[]; behaviour: B[]; training: T[]; exhausted: boolean }): LogDay<E, B, T>[] {
  const oldest = events.length ? startOfLocalDay(Math.min(...events.map((e) => e.at))) : Infinity;
  const days = new Map<number, LogDay<E, B, T>>();
  const dayOf = (at: number) => {
    const day = startOfLocalDay(at);
    let d = days.get(day);
    if (!d) days.set(day, (d = { day, events: [], behaviour: [], training: [], complete: exhausted || day > oldest }));
    return d;
  };
  for (const e of events) dayOf(e.at).events.push(e);
  const shown = (x: At) => exhausted || startOfLocalDay(x.at) >= oldest;
  for (const b of behaviour) if (shown(b)) dayOf(b.at).behaviour.push(b);
  for (const t of training) if (shown(t)) dayOf(t.at).training.push(t);
  return [...days.values()].sort((a, b) => b.day - a.day);
}

/** What was logged on the day starting at `dayStart`. */
export const onDay = <X extends At>(list: X[], dayStart: number) => {
  const end = nextLocalDay(dayStart);
  return list.filter((x) => x.at >= dayStart && x.at < end);
};
