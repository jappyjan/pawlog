import i18n from "../i18n";
import type { Dog } from "./app";
import type { DogData } from "./useDogData";
import { goalOf, rangeText, rateText } from "../components/health/goal";
import { age } from "./format";
import { dayFull, dayShort, ingredientList, num, percent } from "./labels";
import { addDays, dayOf, type Day } from "./analysis/dates";
import { intakeBetween } from "./analysis/feeding";
import { resolveItem, foodKey } from "./analysis/foods";
import { metricValue, stat } from "./analysis/metrics";
import { stoolScoreOf, stoolWarning } from "./analysis/stool";
import { trialSlips } from "./analysis/trial";
import { weighDays, weightVerdict } from "./analysis/weight";
import { findingsIn, RATES, SIGNS } from "./analysis/vitals";
import { signName, signValue } from "./vitals";
import { BEHAVIOUR_HIGH, SWITCH_WINDOW, WARNING_SCORE } from "./analysis/thresholds";

export type Section = { title: string; lines: string[] };

const MAX_TRIALS = 2;

/** The first `max` lines, and how many more there were. */
function capped(lines: string[], max: number): string[] {
  return lines.length > max ? [...lines.slice(0, max), i18n.t("vetSummary.more", { count: lines.length - max })] : lines;
}
const clip = (s: string, max = 90) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max)}…` : one;
};

/**
 * Everything the vet summary says about [from, to], as plain lines: the page and the copied
 * text are the same content. No member names anywhere.
 */
export function vetSummary(dog: Dog, data: DogData, from: Day, to: Day): Section[] {
  const t = i18n.t.bind(i18n);
  const inRange = (d: Day) => d >= from && d <= to;
  const days = new Map([...data.days].filter(([d]) => inRange(d)));
  const entries = data.entries.filter((e) => inRange(dayOf(e.at, data.timeZone)));
  const out: Section[] = [];
  const add = (title: string, lines: string[]) => out.push({ title, lines });
  // A period can cross a new year, and courses can be years old.
  const date = (d: Day) => (d.slice(0, 4) === to.slice(0, 4) ? dayShort(d) : dayFull(d));

  // Weight and goal
  const weighins = weighDays(days);
  const goal = goalOf(dog);
  const goalText = [goal.direction && t(`goals.${goal.direction}`), rangeText(goal)].filter(Boolean).join(", ");
  const verdict = weightVerdict(weighDays(data.days).filter((w) => w.day <= to), goal, to);
  add(t("vetSummary.weight"), [
    weighins.length
      ? t("vetSummary.weightLine", { from: num(weighins[0].kg, 1), to: num(weighins.at(-1)!.kg, 1), count: weighins.length })
      : t("vetSummary.noWeight"),
    ...(goalText ? [t("vetSummary.goal", { what: goalText })] : []),
    ...(verdict.perWeekKg !== null ? [t("vetSummary.trend", { rate: rateText(verdict.perWeekKg, verdict.perWeekShare!) })] : []),
  ]);

  // Feeding and treats
  const intake = intakeBetween(data.days, from, to, data.today);
  add(t("vetSummary.feeding"), [
    intake.avg === null
      ? t("vetSummary.noIntake")
      : t("vetSummary.intake", { kcal: num(intake.avg), count: intake.days.length, basis: t(intake.mode === "marked" ? "vetSummary.marked" : "vetSummary.estimate") }),
    ...(dog.kcalGoalPerDay ? [t("vetSummary.goal", { what: t("goals.kcalLine", { kcal: num(dog.kcalGoalPerDay) }) })] : []),
    ...(intake.treatShare !== null ? [t("vetSummary.treatShare", { share: percent(intake.treatShare) })] : []),
  ]);

  // Foods: what is fed lately first, so a new food is not cut off, then by days eaten
  const foods = new Map<string, { name: string; ingredients?: string[]; days: Set<Day> }>();
  for (const e of entries) {
    if (e.type !== "meal" || e.appetite === "none") continue;
    for (const item of e.items ?? []) {
      const food = resolveItem(item, data.foodIndex);
      const key = foodKey(item, food);
      const row = foods.get(key) ?? { name: food?.name ?? item.name, ingredients: food?.ingredients, days: new Set<Day>() };
      row.days.add(dayOf(e.at, data.timeZone));
      foods.set(key, row);
    }
  }
  const lately = addDays(to, -(SWITCH_WINDOW - 1));
  const recent = (eaten: Set<Day>) => [...eaten].some((d) => d >= lately);
  const foodLines = [...foods.values()]
    .sort((a, b) => Number(recent(b.days)) - Number(recent(a.days)) || b.days.size - a.days.size)
    .map((f) =>
      t("vetSummary.foodLine", {
        name: f.name,
        count: f.days.size,
        ingredients: f.ingredients === undefined ? t("vetSummary.untagged") : f.ingredients.length ? ingredientList(f.ingredients) : t("vetSummary.noneListed"),
      }),
    );
  add(t("vetSummary.foods"), foodLines.length ? capped(foodLines, 6) : [t("vetSummary.noFoods")]);

  // Food trials touching the period
  const trials = data.trials.filter((x) => x.start <= to && (x.endedOn ?? data.today) >= from);
  trials.slice(0, MAX_TRIALS).forEach((x, i) => {
    const { slips, unchecked } = trialSlips(x, data.entries, data.foodIndex, data.timeZone, data.today);
    const unknown = unchecked.filter((u) => inRange(u.day)).length;
    const counted = slips.filter((s) => inRange(s.day) && !(s.source === "meal" && s.ignored));
    add(t("vetSummary.trial"), [
      t("vetSummary.trialLine", {
        rule: t(x.mode === "only" ? "trial.onlyList" : "trial.avoidList", { list: ingredientList(x.ingredients) }),
        date: dayFull(x.start),
        status: t(x.status === "active" ? "vetSummary.running" : x.status === "finished" ? "trial.finished" : "trial.stopped"),
      }),
      ...x.reintros.map((r) => t("vetSummary.reintroLine", { what: ingredientList(r.ingredients), date: date(r.start) })),
      t("vetSummary.slipCount", { count: counted.length }),
      ...capped(
        counted.map((s) => `${date(s.day)}: ${s.source === "meal" ? `${s.foods.join(", ")} (${ingredientList(s.ingredients)})` : clip(s.text, 60)}`),
        4,
      ),
      ...(unknown ? [t("trial.unchecked", { count: unknown })] : []),
      ...(x.conclusion && x.status !== "active" ? [t("vetSummary.conclusion", { what: t(`trial.${x.conclusion}`) })] : []),
      ...(i === MAX_TRIALS - 1 && trials.length > MAX_TRIALS ? [t("vetSummary.moreTrials", { count: trials.length - MAX_TRIALS })] : []),
    ]);
  });

  // Medications
  const meds = data.periods
    .filter((p) => p.from <= to && p.to >= from)
    .sort((a, b) => b.from.localeCompare(a.from))
    .map((p) => {
      const line = t("vetSummary.medLine", {
        name: p.deleted ? t("factor.deletedMed") : [p.name, data.medications.find((m) => m.id === p.medicationId)?.dosage].filter(Boolean).join(" "),
        from: dayFull(p.from),
        to: p.ongoing ? t("vetSummary.ongoing") : dayFull(p.to),
      });
      return [line, p.approximate && t("vetSummary.approxStart"), p.approximateEnd && t("vetSummary.approxEnd")].filter(Boolean).join(" ");
    });
  add(t("vetSummary.medications"), meds.length ? capped(meds, 6) : [t("vetSummary.noMeds")]);

  // Behaviours
  const behaviours = data.behaviours.flatMap((b) => {
    const values = [...days.values()].flatMap((d) => d.behaviour.get(b._id) ?? []);
    const s = stat(values);
    if (!s.n) return [];
    return [t("vetSummary.behaviourLine", { name: b.name, avg: num(s.avg!, 1), bad: values.filter((v) => v >= BEHAVIOUR_HIGH).length, count: s.n })];
  });
  add(t("vetSummary.behaviours"), behaviours.length ? capped(behaviours, 6) : [t("vetSummary.noBehaviours")]);

  // Stool, with warning signs by date
  const scores = stat([...days.values()].map((d) => metricValue(d, { kind: "stool" })));
  const loose = [...days.values()].filter((d) => d.stool?.loose).length;
  const warnings = entries
    .filter((e) => (e.type === "poop" || e.poop) && stoolWarning(e))
    .sort((a, b) => b.at - a.at)
    .map((e) => {
      const score = stoolScoreOf(e) ?? 0;
      const what = [
        e.stoolColor === "black" || e.stoolColor === "red" ? t(`stool.color.${e.stoolColor}`) : null,
        ...(e.stoolFlags ?? []).filter((f) => f === "blood" || f === "worms").map((f) => t(`stool.flag.${f as "blood" | "worms"}`)),
        score >= WARNING_SCORE ? t("vetSummary.score", { score }) : null,
      ].filter(Boolean);
      return `${date(dayOf(e.at, data.timeZone))}${what.length ? ` (${what.join(", ")})` : ""}`;
    });
  add(t("vetSummary.stool"), [
    scores.n ? t("vetSummary.stoolLine", { avg: num(scores.avg!, 1), loose, count: scores.n }) : t("vetSummary.noStool"),
    ...(warnings.length ? [t("vetSummary.warningLine", { list: capped(warnings, 6).join(", ") })] : []),
  ]);

  // Health checks, for those who do them
  const checks = entries.flatMap((e) => (e.vitals ? [{ at: e.at, vitals: e.vitals, day: dayOf(e.at, data.timeZone) }] : [])).sort((a, b) => b.at - a.at);
  if (checks.length) {
    const rates = RATES.flatMap((r) => {
      const s = stat([...days.values()].map((d) => metricValue(d, { kind: r })));
      const counts = checks.flatMap((c) => c.vitals[r] ?? []);
      return s.n ? [t(`vetSummary.${r}`, { avg: num(s.avg!), min: num(Math.min(...counts)), max: num(Math.max(...counts)), count: s.n })] : [];
    });
    const figure = checks.find((c) => c.vitals.body !== undefined);
    const off = checks.flatMap(({ day, vitals }) => {
      const seen = findingsIn(vitals).filter((f) => f.sign !== "body").map((f) => `${signName(f.sign)}: ${signValue(f.sign, vitals[f.sign]!)}`);
      return seen.length ? [`${date(day)} (${seen.join(", ")})`] : [];
    });
    // Only what was really looked at counts as fine.
    const signs = SIGNS.filter((s) => s !== "body" && checks.some((c) => c.vitals[s] !== undefined));
    const looked = checks.filter((c) => signs.some((s) => c.vitals[s] !== undefined)).length;
    add(t("vetSummary.checks"), [
      ...rates,
      ...(figure ? [t("vetSummary.figure", { value: signValue("body", figure.vitals.body!), date: date(figure.day) })] : []),
      ...(off.length ? [t("vetSummary.warningLine", { list: capped(off, 6).join(", ") })] : looked ? [t("vetSummary.checksFine", { count: looked, what: signs.map(signName).join(", ") })] : []),
    ]);
  }

  // Symptoms and vet visits
  const visits = entries
    .filter((e) => e.type === "vet" || e.type === "symptom")
    .sort((a, b) => b.at - a.at)
    .map((e) => [`${date(dayOf(e.at, data.timeZone))} ${t(`change.${e.type as "vet" | "symptom"}`)}`, clip(e.notes ?? "")].filter(Boolean).join(": "));
  add(t("vetSummary.visits"), visits.length ? capped(visits, 7) : [t("vetSummary.noVisits")]);

  return out;
}

/** Name, breed, age, sex. */
export function basics(dog: Dog): string {
  const t = i18n.t.bind(i18n);
  return [
    dog.breed,
    age(dog.birthDate),
    dog.birthDate && t("vetSummary.born", { date: dayFull(dog.birthDate) }),
    dog.sex && t(dog.sex === "male" ? "dog.male" : "dog.female"),
    dog.neutered && t("vetSummary.neutered"),
  ]
    .filter(Boolean)
    .join(" · ");
}
