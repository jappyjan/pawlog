import { useTranslation } from "react-i18next";
import { trialStep, type Trial } from "../../lib/analysis/trial";
import { diffDays, type Day } from "../../lib/analysis/dates";
import { BASELINE_DAYS } from "../../lib/analysis/thresholds";
import { dayShort, ingredientList } from "../../lib/labels";

/** Where the trial stands: baseline, trial weeks, reintroduction. */
export function TrialSteps({ trial, today }: { trial: Trial; today: Day }) {
  const { t } = useTranslation();
  const step = trialStep(trial, today);
  const share = step.step === "reintro" ? 1 : Math.min(1, (diffDays(trial.start, today) + 1) / (trial.weeks * 7));
  // Either may go on longer than planned.
  const week = Math.min(step.week, step.step === "trial" ? step.weeks : step.reintro.weeks);
  const steps = [
    { label: t("trial.baselineStep"), sub: `${BASELINE_DAYS} d`, fill: 1, now: false },
    { label: t("trial.weekStep"), sub: step.step === "trial" ? t("trial.week", { week, weeks: step.weeks }) : "", fill: share, now: step.step === "trial" },
    { label: t("trial.reintroStep"), sub: "", fill: step.step === "reintro" ? 1 : 0, now: step.step === "reintro" },
  ];
  return (
    <div className="mt-2">
      <ol className="grid grid-cols-[1fr_1fr_1.4fr] gap-1.5">
        {steps.map((s) => (
          <li key={s.label} aria-current={s.now ? "step" : undefined}>
            <span className="block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
              <span className="block h-full rounded-full bg-brand" style={{ width: `${s.fill * 100}%` }} />
            </span>
            <span className={`mt-1 block hyphens-auto break-words text-xs ${s.now ? "font-bold" : "text-muted"}`}>{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-1 text-sm font-semibold">
        {step.step === "trial"
          ? t("trial.week", { week, weeks: step.weeks })
          : t("trial.giving", { what: ingredientList(step.reintro.ingredients), date: dayShort(step.reintro.start), week, weeks: step.reintro.weeks })}
      </p>
    </div>
  );
}
