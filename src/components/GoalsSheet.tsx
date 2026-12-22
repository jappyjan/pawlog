import { useState } from "react";
import { useMutation } from "convex/react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { useApp } from "../lib/app";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { errorMessage } from "../lib/format";
import { DEFAULT_TREAT_LIMIT_PCT } from "../lib/analysis/thresholds";
import type { Direction } from "../lib/analysis/weight";

const DIRECTIONS: Direction[] = ["lose", "maintain", "gain"];

/** Weight direction and range, calorie goal and treat limit. Every field can be emptied. */
export function GoalsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t("goals.title", { name: dog.name })}>
      {open && <GoalsForm key={dog._id} onDone={onClose} />}
    </Sheet>
  );
}

function GoalsForm({ onDone }: { onDone: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const toast = useToast();
  const setGoals = useMutation(api.dogs.setGoals);
  const [direction, setDirection] = useState<Direction | null>(dog.goalDirection ?? null);

  const value = (fd: FormData, k: string) => {
    const n = parseFloat(String(fd.get(k) ?? "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };
  const field = (name: string, label: string, initial: number | undefined, placeholder?: string) => (
    <div>
      <label className="label" htmlFor={`goal-${name}`}>{label}</label>
      <input id={`goal-${name}`} name={name} className="input" inputMode="decimal" defaultValue={initial ?? ""} placeholder={placeholder ?? t("common.optional")} />
    </div>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        try {
          await setGoals({
            dogId: dog._id,
            direction,
            weightMinKg: value(fd, "min"),
            weightMaxKg: value(fd, "max"),
            kcalPerDay: value(fd, "kcal"),
            treatLimitPct: value(fd, "treat"),
          });
          toast({ text: t("common.saved") });
          onDone();
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        }
      }}
    >
      <fieldset>
        <legend className="label">{t("goals.direction")}</legend>
        <div className="flex flex-wrap gap-2">
          {DIRECTIONS.map((d) => (
            <button key={d} type="button" aria-pressed={direction === d} className={`chip py-2 ${direction === d ? "chip-on" : ""}`} onClick={() => setDirection(direction === d ? null : d)}>
              {direction === d && "✓ "}
              {t(`goals.${d}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        {field("min", t("goals.min"), dog.goalWeightMinKg)}
        {field("max", t("goals.max"), dog.goalWeightMaxKg)}
        {field("kcal", t("goals.kcal"), dog.kcalGoalPerDay)}
        {field("treat", t("goals.treat"), dog.treatLimitPct, t("goals.treatDefault", { pct: DEFAULT_TREAT_LIMIT_PCT }))}
      </div>
      <p className="text-xs text-muted">{t("goals.hint")}</p>
      <button className="btn-primary w-full">{t("common.save")}</button>
    </form>
  );
}
