/** The health topics in words. What is said is decided in lib/analysis, how it is said here. */
import i18n, { lang } from "../i18n";
import type { ChangeEvent } from "./analysis/beforeAfter";
import type { Connection } from "./analysis/links";
import type { Status } from "./analysis/summary";
import type { Around, BehaviourTopic, FoodTopic, RateTopic, SignsTopic, StoolTopic, TopicFacts, TrainingTopic, WalkingTopic, WeightTopic } from "./analysis/topics";
import { isUrgent, type SignNow } from "./analysis/vitals";
import { dayLong, dayShort, ingredientLabel, ingredientList, num, percent, signed } from "./labels";
import type { DogData } from "./useDogData";
import { adviceText, signName, signValue } from "./vitals";

const t = i18n.t.bind(i18n);

/** Ends a sentence once, also after "14. Dez." */
const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const kg = (n: number) => `${num(n, 1)} kg`;

export type TopicText = {
  name: string;
  /** The number to remember, what it counts, and how it compares. */
  value: string;
  unit: string;
  words: string;
  /** The answer in one sentence, and what it rests on. */
  verdict: string;
  basis: string;
  /** The number before, where a card can show it. */
  before?: string;
};

export function topicText(topic: TopicFacts, dogName: string): TopicText {
  switch (topic.kind) {
    case "behaviour":
      return behaviourText(topic);
    case "stool":
      return stoolText(topic);
    case "weight":
      return weightText(topic, dogName);
    case "food":
      return foodText(topic, dogName);
    case "walking":
      return walkingText(topic);
    case "training":
      return trainingText(topic);
    case "breathing":
    case "pulse":
      return rateText(topic, dogName);
    case "signs":
      return signsText(topic);
  }
}

/** One value of the topic's chart. */
export function topicValue(kind: TopicFacts["kind"], v: number): string {
  switch (kind) {
    case "behaviour":
      return t("patterns.ofThree", { avg: num(v, 1) });
    case "stool":
      return t("topics.stool.share", { share: percent(v) });
    case "weight":
      return kg(v);
    case "food":
      return t("topics.food.perDay", { kcal: num(v) });
    case "walking":
      return t("topics.walking.perDay", { minutes: num(v) });
    case "training":
      return t("topics.training.share", { share: percent(v) });
    case "breathing":
    case "pulse":
      return t("topics.rate.perMin", { value: num(v) });
    case "signs":
      return "";
  }
}

function behaviourText({ name, status, change, before, after, againstBaseline, days, much, high }: BehaviourTopic): TopicText {
  const since = t(againstBaseline ? "topics.sinceTrial" : "topics.sinceBefore");
  const was = before.avg === null ? undefined : num(before.avg, 1);
  return {
    name,
    before: was,
    value: after.avg === null ? "–" : num(after.avg, 1),
    unit: t("topics.of3"),
    words: status === "noData" ? t("topics.fewDays") : change === null ? t("topics.noCompare") : change === "same" ? t("topics.unchanged") : t(change === "better" ? "topics.betterWas" : "topics.worseWas", { before: was }),
    verdict:
      status === "noData"
        ? t("topics.behaviour.noData")
        : change === null
          ? t(high ? "topics.behaviour.onlyNowBad" : "topics.behaviour.onlyNow")
          : change === "better"
            ? t(much ? "topics.behaviour.muchBetter" : "topics.behaviour.better", { since })
            : change === "worse"
              ? t("topics.behaviour.worse", { since })
              : t(high ? "topics.behaviour.stillBad" : "topics.behaviour.same"),
    basis: was === undefined || after.avg === null ? t("topics.behaviour.basisDays", { count: after.n }) : t("topics.behaviour.basis", { before: was, since, now: num(after.avg, 1), count: after.n, of: days }),
  };
}

function stoolText({ status, change, after, looseBefore, looseAfter, againstBaseline, firmness, warning }: StoolTopic): TopicText {
  const sign = warning && { what: t(`topics.stool.sign.${warning.reason}`), count: warning.count, date: dayShort(warning.day) };
  // What makes it worth watching, so that the answer never leaves the reason out.
  const seen = sign ? t("topics.stool.seen", sign) : change === "worse" ? t("topics.stool.worse") : null;
  const words = firmness && t(`topics.stool.${firmness}`);
  const share = { loose: Math.round((looseAfter ?? 0) * after.n), count: after.n };
  const before = looseBefore === null ? undefined : percent(looseBefore);
  return {
    name: t("topics.stoolName"),
    before,
    value: looseAfter === null ? "–" : percent(looseAfter),
    unit: t("topics.stool.unit"),
    words: sign
      ? capital(t("topics.stool.seenShort", sign))
      : status === "noData"
        ? t("topics.fewDays")
        : change === null
          ? t("topics.noCompare")
          : change === "better"
            ? t("topics.stool.better")
            : change === "worse"
              ? t("topics.stool.worse")
              : t("topics.unchanged"),
    verdict: stop(words && seen ? t(firmness === "firm" ? "topics.stool.but" : "topics.stool.and", { firmness: words, seen }) : (words ?? (seen ? capital(seen) : t("topics.stool.noData")))),
    basis: !after.n ? "" : before === undefined ? t("topics.stool.basis", share) : t(againstBaseline ? "topics.stool.basisTrial" : "topics.stool.basisBefore", { ...share, before }),
  };
}

function weightText({ verdict: w }: WeightTopic, name: string): TopicText {
  const grams = w.perWeekKg === null ? null : Math.round((w.perWeekKg * 1000) / 10) * 10;
  return {
    name: t("events.weight"),
    value: w.latest ? num(w.latest.kg, 1) : "–",
    unit: "kg",
    words: grams === null ? t("topics.weight.noTrend") : w.trend === "flat" ? t("topics.weight.steady") : t("topics.weight.rate", { grams: signed(grams) }),
    verdict: weightSentence(w, name),
    basis: w.latest ? `${stop(t("topics.weight.latest", { kg: kg(w.latest.kg), date: dayLong(w.latest.day) }))} ${t("topics.weight.weighIns", { count: w.count })}` : "",
  };
}

function weightSentence(w: WeightTopic["verdict"], name: string) {
  if (w.vet) return t(`topics.weight.${w.vet}`);
  const level = t(w.trend === "rising" ? "topics.weight.rising" : w.trend === "falling" ? "topics.weight.falling" : "topics.weight.level", { name });
  switch (w.state) {
    case "none":
    case "fewData":
      return t("topics.weight.fewData");
    case "onTrack": {
      if (w.toGoKg === null) return t("topics.weight.asWanted");
      const grams = num(Math.max(50, Math.round((w.toGoKg * 1000) / 50) * 50));
      return w.etaDay ? stop(t("topics.weight.leftUntil", { grams, date: dayShort(w.etaDay) })) : t("topics.weight.left", { grams });
    }
    case "inRange":
      return t("topics.weight.inRange");
    case "steady":
      // Without a range there is none to be in.
      return w.position === "in" ? t("topics.weight.inRange") : level;
    case "past":
      return t(w.position === "below" ? "topics.weight.below" : "topics.weight.above");
    case "wrongWay":
      return t("topics.weight.wrongWay");
    case "flat":
      return t("topics.weight.flat");
    case "drifting":
      return level;
    case "noGoal":
      return `${level} ${t("topics.food.needGoal")}`;
  }
}

function foodText({ intake, verdict, weight, limit, treatsHigh, kcalGoal }: FoodTopic, name: string): TopicText {
  // Just over the limit must not read "10%, 10% at most".
  const close = treatsHigh && percent(intake.treatShare!) === percent(limit);
  const share = intake.treatShare === null ? null : close ? `${num(intake.treatShare * 100, 1)}%` : percent(intake.treatShare);
  return {
    name: t("topics.foodName"),
    value: intake.avg === null ? "–" : num(Math.round(intake.avg / 5) * 5),
    unit: t("topics.food.unit"),
    words: treatsHigh ? t("topics.food.treatsHigh", { share }) : kcalGoal ? t("topics.food.goal", { kcal: num(kcalGoal) }) : t("topics.food.noGoal"),
    verdict: verdict.vet ? t("feeding.vet") : treatsHigh ? t("topics.food.tooManyTreats", { share, limit: percent(limit) }) : intake.avg === null ? t("topics.food.noData") : foodSentence(verdict, weight, kcalGoal, name),
    basis: [intake.avg !== null && t("topics.food.basis", { count: intake.days.length }), share !== null && t("topics.food.treats", { share, limit: percent(limit) })].filter(Boolean).join(" "),
  };
}

function foodSentence(f: FoodTopic["verdict"], w: FoodTopic["weight"], kcalGoal: number | undefined, name: string) {
  switch (f.answer) {
    case "right":
      return t(w.trend === "falling" ? "topics.food.rightFalling" : w.trend === "rising" ? "topics.food.rightRising" : "topics.food.rightFlat", { name });
    case "notLosing":
      return t("topics.food.notLosing", { name });
    case "moreThanNeeded":
    case "moreOrMissing":
      return t("topics.food.more");
    case "notEnough":
    case "notGaining":
    case "notGainingMayMissMeals":
    case "fallingMayMissMeals":
      return t("topics.food.less");
    default:
      // Below or at the goal can't be told while meals may be missing.
      return t(f.vsGoal ? `topics.food.${f.vsGoal}` : kcalGoal ? "topics.food.estimate" : "topics.food.needGoal");
  }
}

function walkingText({ minutes, before, after, walks, walkGoal }: WalkingTopic): TopicText {
  return {
    name: t("topics.walkingName"),
    value: after.avg === null ? "–" : num(after.avg),
    unit: t("topics.walking.unit"),
    words: minutes === null ? t("topics.noCompare") : minutes === "same" ? t("topics.walking.usual") : t("topics.was", { before: num(before.avg!) }),
    verdict:
      after.avg === null
        ? t(walks.n ? "topics.walking.noDuration" : "topics.walking.none")
        : minutes === "up" || minutes === "down" || minutes === "same"
          ? t(`topics.walking.${minutes}`)
          : t("topics.walking.noCompare"),
    basis: walks.avg === null ? "" : t("topics.walking.basis", { rounds: num(walks.avg, 1), goal: walkGoal, count: after.n || walks.n }),
  };
}

function trainingText({ name, tries, recent, before, lastDay }: TrainingTopic): TopicText {
  return {
    name,
    value: recent.n ? `${recent.first}/${recent.n}` : "–",
    unit: t("topics.training.unit"),
    words: before ? t("topics.training.was", before) : t("topics.training.tries", { count: tries }),
    verdict: recent.n ? t("topics.training.firstCue", { first: recent.first, count: recent.n }) : t("topics.training.none"),
    basis: lastDay ? stop(t("topics.training.basis", { count: recent.n, date: dayLong(lastDay) })) : "",
  };
}

function rateText({ kind, status, latest, off, limits, before, after, rate }: RateTopic, name: string): TopicText {
  const date = latest && dayShort(latest.day);
  return {
    name: t(`topics.${kind}.name`),
    value: latest ? num(latest.value) : "–",
    unit: t(`topics.${kind}.unit`),
    words: !latest ? t("topics.rate.never") : status === "noData" ? t("topics.rate.lastOn", { date }) : off ? t(off === "high" ? "topics.rate.above" : "topics.rate.below", { limit: num(limits[off]) }) : t("topics.rate.average", { avg: num(after.avg!) }),
    verdict: !latest
      ? t(`topics.${kind}.never`)
      : status === "noData"
        ? stop(t(`topics.${kind}.old`, { date }))
        : off
          ? t(off === "high" ? `topics.${kind}.high` : "topics.pulse.low", { name, limit: num(limits[off]) })
          : status === "watch"
            ? t("topics.breathing.rising")
            : t(`topics.${kind}.ok`),
    basis: [
      latest && after.avg !== null && t(rate !== null ? "topics.rate.basisBefore" : "topics.rate.basis", { avg: num(after.avg), count: after.n, before: num(before.avg ?? 0) }),
      t(kind === "breathing" ? "topics.breathing.usual" : "topics.pulse.usual", { low: num(limits.low), high: num(limits.high) }),
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/** A sign that stands out, on its own: with an older one the reader has to learn what was seen, and when. */
const foundText = (s: SignNow) => [s.stale && stop(t("vitals.seenOn", { sign: signName(s.sign), value: signValue(s.sign, s.value), date: dayShort(s.day) })), adviceText(s)].filter(Boolean).join(" ");

function signsText({ signs, found }: SignsTopic): TopicText {
  const days = signs.map((s) => s.day).sort();
  return {
    name: t("topics.signs.name"),
    value: signs.length ? `${signs.length - found.length}/${signs.length}` : "–",
    unit: t("topics.signs.unit"),
    words: signs.length ? t("topics.rate.lastOn", { date: dayShort(days.at(-1)!) }) : t("topics.rate.never"),
    // Everything urgent, else the first thing: the rest is in the list below.
    verdict: found.length ? found.filter((s, i) => i === 0 || isUrgent(s)).map(foundText).join(" ") : t(signs.length ? "topics.signs.ok" : "topics.signs.none"),
    basis: signs.length ? stop(t("topics.signs.basis", { date: dayLong(days.at(-1)!) })) : "",
  };
}

/** The health page's question about the weight. Yes and no only where they answer it. */
export function weightQuestion(topic: WeightTopic, direction: string | undefined, name: string): { q: string; yes: string } {
  const { vet, state } = topic.verdict;
  // In the range or past it the question is no longer whether the weight moves.
  const asked = topic.status !== "noData" && state !== "inRange" && state !== "past" && (direction === "lose" || direction === "gain");
  return {
    q: asked ? t(direction === "lose" ? "health.q.losing" : "health.q.gaining", { name }) : t("health.q.weight"),
    yes: !asked || vet ? "" : `${t(topic.status === "ok" ? "health.yes" : "health.no")} `,
  };
}

/* ---------- What goes with better and worse days ---------- */

const factorName = (f: Connection["factor"], data: DogData) => (f.kind === "medication" ? (data.medications.find((m) => m.id === f.id)?.name ?? t("factor.deletedMed")) : ingredientLabel(f.id));
export const connectionName = (l: Connection, data: DogData) => l.factors.map((f) => factorName(f, data)).join(" + ");
/** The same inside a sentence, where English doesn't capitalise ingredients. */
export const suspectName = (l: Connection, data: DogData) => (lang() === "de" ? connectionName(l, data) : connectionName(l, data).toLowerCase());
/** What the dog may not take: a guess, nothing found, or too little to say. */
export const reactionText = ({ suspect, compared }: { suspect: Connection | null; compared: string[] }, data: DogData) => (suspect ? guess(suspect, data) : t(compared.length ? "connections.nothing" : "connections.tooFew"));
const guess = (l: Connection, data: DogData) => t(l.verdict === "standsOut" ? "connections.probably" : "connections.maybe", { what: suspectName(l, data) });

export function outcomeName({ outcome }: Connection, data: DogData) {
  return outcome.kind === "stool" ? t("topics.stoolName") : (data.behaviours.find((b) => b._id === outcome.id)?.name ?? "");
}
/** What the two bars of a connection measure. */
export const scaleOf = (l: Connection, data: DogData) => (l.outcome.kind === "stool" ? t("connections.looseShare") : t("connections.scale", { name: outcomeName(l, data) }));
export const certainty = (l: Connection) => t(l.verdict === "standsOut" ? "verdict.standsOut" : l.verdict === "possible" ? "verdict.possible" : "connections.hint");
export function sideOf(l: Connection, side: "with" | "without"): { share: number; text: string } {
  const { loose, avg } = l[side];
  return l.outcome.kind === "stool" ? { share: loose ?? 0, text: percent(loose ?? 0) } : { share: (avg ?? 0) / 3, text: num(avg ?? 0, 1) };
}

/* ---------- Changes, and whether they helped ---------- */

export function changeName(c: ChangeEvent, trials: DogData["trials"]) {
  const what = c.ingredients ? ingredientList(c.ingredients) : c.name || t("factor.deletedMed");
  switch (c.kind) {
    case "food":
    case "medStart":
    case "medEnd":
    case "reintro":
      return t(`changed.${c.kind}`, { what });
    case "vet":
      return t("change.vet");
    case "trialStart":
      return t(trials.find((x) => c.id === `trial:${x.id}`)?.mode === "avoid" ? "changed.trialAvoid" : "changed.trialOnly", { what });
    case "trialEnd":
      return t("changed.trialEnd");
  }
}

export function aroundText(kind: TopicFacts["kind"], a: Around): { before: string; after: string; word: string } | { why: string } {
  if (a.change === null) return { why: t(a.unsure ? "changed.unsure" : "changed.tooFew") };
  const value = (v: number) => (kind === "stool" ? percent(v) : num(v, kind === "behaviour" || kind === "weight" ? 1 : 0));
  return { before: value(a.before), after: value(a.after), word: a.change === "better" || a.change === "worse" ? t(`compare.${a.change}`) : t(`changed.${a.change}`) };
}

export const statusText = (s: Status) => t(`status.${s}`);
