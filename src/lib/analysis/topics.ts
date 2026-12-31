import { addDays, dayOf, dayRange, diffDays, type Day } from "./dates";
import type { Days } from "./days";
import { windowsAround, type ChangeEvent } from "./beforeAfter";
import { compareBehaviour, compareCalories, compareRate, compareStool, compareWalking, compareWeight, looseShare, type Change, type Comparison } from "./compare";
import { averageIntake, feedingVerdict, feedingWindow, intakeBetween, treatLimit, type FeedingVerdict, type Intake } from "./feeding";
import { metricValue, stat, type Stat } from "./metrics";
import { worstWarning, type StoolReason } from "./stool";
import { behaviourRow, stoolRow, summarySpans, type Status } from "./summary";
import {
  BEHAVIOUR_HIGH,
  BEHAVIOUR_MUCH,
  DEFAULT_WALK_GOAL,
  LOOSE_SHARE_HIGH,
  LOOSE_SHARE_LOW,
  MIN_DAYS_AVERAGE,
  SUMMARY_DAYS,
  TRAINING_CHANGE,
  TRAINING_MIN_TRIES,
  TRAINING_WINDOW,
  WALK_GOAL_SHARE,
} from "./thresholds";
import type { Trial } from "./trial";
import type { Entry } from "./types";
import { isPuppy, isUrgent, latestRate, latestSigns, rateLimits, rateOff, type Rate, type Reading, type SignNow } from "./vitals";
import { weighDays, weightVerdict, type Goal, type WeightVerdict } from "./weight";

/** The dog's log and what is wanted for the dog, as far as the health topics need them. */
export type TopicInput = {
  days: Days;
  entries: Entry[];
  /** First day of the loaded range; a trial's baseline can lie before it. */
  from: Day;
  today: Day;
  timeZone: string;
  trial?: Trial;
  goal: Goal;
  kcalGoal?: number;
  treatLimitPct?: number;
  walkGoal?: number;
  birthDate?: Day;
  /** The watched ones only, commands with their tries, oldest first. */
  behaviours: { id: string; name: string }[];
  commands: { id: string; name: string; tries: Try[] }[];
};
export type Try = { at: number; result: number };

export type TopicKind = "behaviour" | "stool" | "weight" | "food" | "walking" | "training" | Rate | "signs";
type Trend = "better" | "worse" | "same" | null;

type Base<K extends TopicKind> = {
  /** Its page: /health/<id> */
  id: string;
  kind: K;
  status: Status;
  /** Good or bad news; null when there is nothing to compare with. */
  change: Trend;
};
export type BehaviourTopic = Base<"behaviour"> & { name: string; before: Stat; after: Stat; againstBaseline: boolean; /** Length of the period "now" stands for. */ days: number; much: boolean; high: boolean };
export type StoolTopic = Base<"stool"> & {
  before: Stat;
  after: Stat;
  looseBefore: number | null;
  looseAfter: number | null;
  againstBaseline: boolean;
  /** How firm it mostly was; null without enough scored days to say so. */
  firmness: "firm" | "sometimes" | "often" | null;
  /** The most serious warning sign of the last four weeks. */
  warning: { reason: StoolReason; count: number; day: Day } | null;
};
export type WeightTopic = Base<"weight"> & { verdict: WeightVerdict };
export type FoodTopic = Base<"food"> & { intake: Intake; verdict: FeedingVerdict; weight: WeightVerdict; limit: number; treatsHigh: boolean; kcalGoal?: number };
export type WalkingTopic = Base<"walking"> & Omit<Comparison, "change"> & { minutes: Change | null; walks: Stat; walkGoal: number };
export type TrainingTopic = Base<"training"> & {
  name: string;
  tries: number;
  /** First cues among the latest tries, and among the full window before them. */
  recent: { first: number; n: number };
  before: { first: number; n: number } | null;
  lastDay: Day | null;
};
/** Breathing or pulse at rest. */
export type RateTopic<K extends Rate = Rate> = K extends Rate
  ? Base<K> & {
      latest: Reading | null;
      /** How the latest count lies outside what is fine; null when it is fine or too long ago. */
      off: "high" | "low" | null;
      limits: { low: number; high: number };
      before: Stat;
      after: Stat;
      rate: Change | null;
    }
  : never;
/** What was seen and felt in the latest health checks. */
export type SignsTopic = Base<"signs"> & { signs: SignNow[]; /** Those that stand out, the most pressing first. */ found: SignNow[]; /** Also when that is too long ago to say anything. */ lastDay: Day | null };
export type TopicFacts = BehaviourTopic | StoolTopic | WeightTopic | FoodTopic | WalkingTopic | TrainingTopic | RateTopic | SignsTopic;

/** Which warning sign to name: the most serious one, how often it was seen, and when last. */
export function stoolWarningIn({ entries, timeZone, today }: Pick<TopicInput, "entries" | "timeZone" | "today">): StoolTopic["warning"] {
  const from = addDays(today, -(SUMMARY_DAYS - 1));
  const seen = entries
    .filter((e) => e.type === "poop" || e.poop)
    .map((e) => ({ ...e, day: dayOf(e.at, timeZone) }))
    .filter(({ day }) => day >= from && day <= today)
    .sort((a, b) => a.at - b.at);
  const worst = worstWarning(seen);
  return worst && { reason: worst.reason, count: worst.hits.length, day: worst.hits.at(-1)!.day };
}

function behaviourTopic({ days, today, trial }: TopicInput, { id, name }: { id: string; name: string }): BehaviourTopic {
  const { before, after, change, status, againstBaseline } = behaviourRow(days, id, today, trial);
  const { current } = summarySpans(today, trial);
  const delta = before.avg === null || after.avg === null ? 0 : Math.abs(before.avg - after.avg);
  return { id, kind: "behaviour", name, status, change: change as Trend, before, after, againstBaseline, days: diffDays(current.from, current.to) + 1, much: delta >= BEHAVIOUR_MUCH - 1e-9, high: after.avg !== null && after.avg >= BEHAVIOUR_HIGH };
}

function stoolTopic(input: TopicInput): StoolTopic {
  const { before, after, change, status, looseBefore, looseAfter, againstBaseline } = stoolRow(input.days, input.today, input.trial);
  const firmness = looseAfter === null || after.n < MIN_DAYS_AVERAGE ? null : looseAfter < LOOSE_SHARE_LOW ? "firm" : looseAfter < LOOSE_SHARE_HIGH ? "sometimes" : "often";
  return { id: "stool", kind: "stool", status, change: change as Trend, before, after, looseBefore, looseAfter, againstBaseline, firmness, warning: stoolWarningIn(input) };
}

function weightTopic({ days, from, today, goal }: TopicInput): WeightTopic {
  const verdict = weightVerdict(weighDays(days, from), goal, today);
  const { ok, state } = verdict;
  return { id: "weight", kind: "weight", status: ok === null ? "noData" : ok ? "ok" : "watch", change: ok === null ? null : !ok ? "worse" : state === "onTrack" ? "better" : "same", verdict };
}

function foodTopic({ days, today, goal, kcalGoal, treatLimitPct }: TopicInput, weight: WeightVerdict): FoodTopic {
  const window = feedingWindow(days, today);
  const intake = intakeBetween(days, window.from, window.to, today);
  const verdict = feedingVerdict({ direction: goal.direction, trend: weight.trend, position: weight.position, intake, goal: kcalGoal });
  const limit = treatLimit(treatLimitPct);
  const treatsHigh = intake.treatShare !== null && intake.treatShare > limit + 1e-9;
  // Below the calorie goal is no reason to worry on its own: that goal is only an estimate.
  const off = verdict.ok === false || treatsHigh || (verdict.ok === null && verdict.vsGoal === "over");
  return { id: "food", kind: "food", status: intake.avg === null ? "noData" : off ? "watch" : "ok", change: null, intake, verdict, weight, limit, treatsHigh, kcalGoal };
}

function walkingTopic({ days, today, walkGoal = DEFAULT_WALK_GOAL }: TopicInput): WalkingTopic {
  // Yesterday is the last whole day.
  const to = addDays(today, -1);
  const now = { from: addDays(to, -(SUMMARY_DAYS - 1)), to };
  const { before, after, change } = compareWalking(days, { from: addDays(now.from, -SUMMARY_DAYS), to: addDays(now.from, -1) }, now);
  const walks = stat(dayRange(now.from, now.to).map((d) => days.get(d)?.walk?.n));
  const enough = walks.avg !== null && walks.avg >= walkGoal * WALK_GOAL_SHARE - 1e-9;
  return {
    id: "walking",
    kind: "walking",
    status: after.n < MIN_DAYS_AVERAGE ? "noData" : change === "down" && !enough ? "watch" : "ok",
    change: change === "down" ? "worse" : change === "up" ? "better" : change === null ? null : "same",
    minutes: change,
    before,
    after,
    walks,
    walkGoal,
  };
}

function rateTopic<K extends Rate>(kind: K, { days, entries, today, timeZone, birthDate }: TopicInput, weight: WeightVerdict): RateTopic<K> {
  const { current, previous } = summarySpans(today);
  const { before, after, change } = compareRate(days, kind, previous, current);
  const latest = latestRate(entries, kind, timeZone, today);
  const build = { kg: weight.latest?.kg ?? null, puppy: isPuppy(birthDate, today) };
  const recent = latest !== null && latest.day >= current.from;
  const off = recent ? rateOff(kind, latest.value, build) : null;
  // Excitement moves the pulse too easily for a rise within the usual range to mean something.
  const rising = kind === "breathing" && change === "up";
  const topic: Omit<RateTopic, "kind"> & { kind: Rate } = {
    id: kind,
    kind,
    status: !recent ? "noData" : off || rising ? "watch" : "ok",
    change: change === null ? null : rising ? "worse" : "same",
    latest,
    off,
    limits: rateLimits(kind, build),
    before,
    after,
    rate: change,
  };
  return topic as RateTopic<K>;
}

function signsTopic({ entries, timeZone, today }: TopicInput): SignsTopic {
  const { signs, found, lastDay } = latestSigns(entries, timeZone, today);
  return { id: "signs", kind: "signs", status: found.length ? "watch" : signs.length ? "ok" : "noData", change: null, signs, found, lastDay };
}

const firstCues = (tries: Try[]) => ({ first: tries.filter((t) => t.result === 2).length, n: tries.length });

export function trainingTopic({ id, name, tries }: { id: string; name: string; tries: Try[] }, timeZone: string): TrainingTopic {
  const recent = firstCues(tries.slice(-TRAINING_WINDOW));
  const earlier = firstCues(tries.slice(-2 * TRAINING_WINDOW, -TRAINING_WINDOW));
  const before = earlier.n === TRAINING_WINDOW ? earlier : null;
  const delta = before && recent.first - before.first;
  return {
    id,
    kind: "training",
    name,
    status: recent.n < TRAINING_MIN_TRIES ? "noData" : "ok",
    change: delta === null ? null : delta >= TRAINING_CHANGE ? "better" : delta <= -TRAINING_CHANGE ? "worse" : "same",
    tries: tries.length,
    recent,
    before,
    lastDay: tries.length ? dayOf(tries.at(-1)!.at, timeZone) : null,
  };
}

/** Everything the health page is about: behaviours first, commands last. */
export function topicsOf(input: TopicInput): TopicFacts[] {
  const weight = weightTopic(input);
  return [
    ...input.behaviours.map((b) => behaviourTopic(input, b)),
    stoolTopic(input),
    weight,
    foodTopic(input, weight.verdict),
    walkingTopic(input),
    rateTopic("breathing", input, weight.verdict),
    rateTopic("pulse", input, weight.verdict),
    signsTopic(input),
    ...input.commands.map((c) => trainingTopic(c, input.timeZone)),
  ];
}

/* ---------- Week by week ---------- */

export type Week = { from: Day; to: Day; value: number | null };

/** Seven-day blocks ending today, so the newest is never half a week. */
export const blocks = (today: Day, n: number): { from: Day; to: Day }[] =>
  Array.from({ length: n }, (_, i) => {
    const to = addDays(today, -7 * (n - 1 - i));
    return { from: addDays(to, -6), to };
  });

/** A topic's value in each of the last `n` weeks; null where nothing tells. */
export function weeksOf(input: TopicInput, topic: Pick<TopicFacts, "kind" | "id">, n: number): Week[] {
  const { days, today, timeZone } = input;
  const daily = (from: Day, to: Day, pick: (day: Day) => number | null) => stat(dayRange(from, to).map(pick)).avg;
  const tries = topic.kind === "training" ? (input.commands.find((c) => c.id === topic.id)?.tries ?? []).map((t) => ({ ...t, day: dayOf(t.at, timeZone) })) : [];
  const value = (from: Day, to: Day): number | null => {
    switch (topic.kind) {
      case "behaviour":
        return daily(from, to, (d) => metricValue(days.get(d), { kind: "behaviour", id: topic.id }));
      case "stool":
        return looseShare(days, { from, to });
      case "weight":
        return daily(from, to, (d) => metricValue(days.get(d), { kind: "weight" }));
      case "food":
        return averageIntake(days, dayRange(from, to), today).avg;
      case "walking":
        // Today is not over yet.
        return daily(from, to, (d) => (d < today ? metricValue(days.get(d), { kind: "walking" }) : null));
      case "training": {
        const week = firstCues(tries.filter((t) => t.day >= from && t.day <= to));
        return week.n ? week.first / week.n : null;
      }
      case "breathing":
      case "pulse":
        return daily(from, to, (d) => metricValue(days.get(d), { kind: topic.kind as Rate }));
      case "signs":
        return null;
    }
  };
  return blocks(today, n).map((w) => ({ ...w, value: value(w.from, w.to) }));
}

/* ---------- Around a change ---------- */

/** The changes in [from, to] that may show in a topic. */
export function changesFor<C extends Pick<ChangeEvent, "day" | "kind">>(kind: TopicKind, changes: C[], trials: Pick<Trial, "start">[], from: Day, to: Day): C[] {
  // Training is not explained by food or medication, and signs have no course over time.
  if (kind === "training" || kind === "signs") return [];
  return changes.filter(
    (c) =>
      c.day >= from &&
      c.day <= to &&
      !(c.kind === "vet" && kind === "food") &&
      // A trial's first day brings its food along, which is no change of its own.
      !(c.kind === "food" && trials.some((x) => x.start === c.day)),
  );
}

export type Around = { before: number; after: number; change: Change } | { change: null; /** Enough days, but meals may be missing. */ unsure: boolean };

/** A topic up to four weeks before and after something changed; null for what has none. */
export function aroundChange({ days, today }: Pick<TopicInput, "days" | "today">, topic: Pick<TopicFacts, "kind" | "id">, day: Day): Around | null {
  const { before, after } = windowsAround(day, SUMMARY_DAYS, today);
  const of = (c: Comparison, unsure = false): Around => (c.change === null ? { change: null, unsure } : { before: c.before.avg!, after: c.after.avg!, change: c.change });
  switch (topic.kind) {
    case "behaviour":
      return of(compareBehaviour(days, topic.id, before, after));
    case "stool": {
      const c = compareStool(days, before, after);
      return c.change === null ? { change: null, unsure: false } : { before: c.looseBefore!, after: c.looseAfter!, change: c.change };
    }
    case "weight":
      return of(compareWeight(days, before, after));
    case "food": {
      const c = compareCalories(days, before, after, today);
      return of(c, c.unsure);
    }
    case "walking":
      return of(compareWalking(days, before, after));
    case "breathing":
    case "pulse":
      return of(compareRate(days, topic.kind, before, after));
    case "training":
    case "signs":
      return null;
  }
}

/* ---------- The answers above the cards ---------- */

export type BehaviourAnswer = "none" | "tooFew" | "worse" | "partlyWorse" | "better" | "partlyBetter" | "same";

/** Whether the behaviour is improving, over all watched ones. */
export function behaviourAnswer(topics: BehaviourTopic[]): { answer: BehaviourAnswer; status: Status } {
  // One that was only just added has nothing to compare yet and does not water down the answer.
  const known = topics.filter((b) => b.change);
  const [better, worse] = (["better", "worse"] as const).map((c) => known.filter((b) => b.change === c).length);
  const watch = topics.some((b) => b.status === "watch");
  const answer = !topics.length ? "none" : !known.length ? "tooFew" : worse ? (worse === known.length ? "worse" : "partlyWorse") : better === known.length && !watch ? "better" : better ? "partlyBetter" : "same";
  return { answer, status: worse || watch ? "watch" : topics.every((b) => b.status === "noData") ? "noData" : "ok" };
}

export type TrainingAnswer = "tooFew" | "better" | "mixed" | "worse" | "same";

/** Whether the dog responds better, over all commands. No status when it got worse: that is news, not a health concern. */
export function trainingAnswer(topics: TrainingTopic[]): { answer: TrainingAnswer; status: Status | null } {
  const has = (c: Trend) => topics.some((x) => x.change === c);
  if (topics.every((x) => x.change === null)) return { answer: "tooFew", status: "noData" };
  if (has("worse")) return { answer: has("better") ? "mixed" : "worse", status: null };
  return { answer: has("better") ? "better" : "same", status: "ok" };
}

export type VitalsAnswer = { answer: "none" | "old" | "fine"; status: Status } | { answer: "watch"; status: "watch"; /** What to tell. */ watch: (RateTopic | SignsTopic)[]; /** Can't wait. */ urgent: boolean };

/** What the health checks say. */
export function vitalsAnswer(rates: RateTopic[], signs: SignsTopic): VitalsAnswer {
  // Next to "call a vet now" nothing else needs reading.
  if (signs.found.some(isUrgent)) return { answer: "watch", status: "watch", watch: [signs], urgent: true };
  const watch = [...rates, signs].filter((x) => x.status === "watch");
  if (watch.length) return { answer: "watch", status: "watch", watch, urgent: false };
  if ([...rates, signs].some((x) => x.status === "ok")) return { answer: "fine", status: "ok" };
  return { answer: signs.lastDay || rates.some((r) => r.latest) ? "old" : "none", status: "noData" };
}

/** How the dog is doing in one word: "ok" only when something was judged and nothing needs watching. */
export const overall = (topics: Pick<TopicFacts, "status">[]): Status => (topics.some((x) => x.status === "watch") ? "watch" : topics.some((x) => x.status === "ok") ? "ok" : "noData");

/** What needs attention first; the rest keeps its place. */
export const watchFirst = <T>(list: T[], watch: (x: T) => boolean): T[] => [...list.filter(watch), ...list.filter((x) => !watch(x))];
