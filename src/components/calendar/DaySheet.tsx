import { useState } from "react";
import { useQuery } from "convex/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { Sheet } from "../Sheet";
import { MarkDay } from "../MarkDay";
import { EventRow } from "../EventRow";
import { EventSheet } from "../EventSheet";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { addDays, startOfDayIn, type Day } from "../../lib/analysis/dates";
import { metricValue } from "../../lib/analysis/metrics";
import { RATES } from "../../lib/analysis/vitals";
import { dayFull, num } from "../../lib/labels";

/** Everything about one household day. */
export function DaySheet({ data, day, onClose, onDay }: { data: DogData; day: Day | null; onClose: () => void; onDay: (d: Day) => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={day !== null} onClose={onClose} title={day ? dayFull(day) : ""}>
      {day && (
        <>
          <div className="mb-3 flex justify-between gap-2">
            <button type="button" className="chip" disabled={day <= data.from} onClick={() => onDay(addDays(day, -1))}>
              <ChevronLeft className="size-4" aria-hidden /> {t("calendar.prev")}
            </button>
            <button type="button" className="chip" disabled={day >= data.today} onClick={() => onDay(addDays(day, 1))}>
              {t("calendar.next")} <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
          <Body key={day} data={data} day={day} />
        </>
      )}
    </Sheet>
  );
}

function Body({ data, day }: { data: DogData; day: Day }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const events = useQuery(api.events.range, { dogId: dog._id, from: startOfDayIn(day, data.timeZone), to: startOfDayIn(addDays(day, 1), data.timeZone) });
  const [editing, setEditing] = useState<Doc<"events"> | null>(null);
  const d = data.days.get(day);

  const behaviourValues = data.behaviours
    .filter((b) => d?.behaviour.has(b._id))
    .map((b) => [b.name, t("patterns.ofThree", { avg: num(d!.behaviour.get(b._id)!) })]);
  const stool = metricValue(d, { kind: "stool" });
  const weight = metricValue(d, { kind: "weight" });
  const minutes = metricValue(d, { kind: "walking" });
  const values: [string, string][] = [
    ...(behaviourValues as [string, string][]),
    ...(stool !== null ? [[t("calendar.stool"), num(stool, Number.isInteger(stool) ? 0 : 1)] as [string, string]] : []),
    ...(d?.walk ? [[t("calendar.walking"), minutes === null ? t("calendar.walksOnly", { count: d.walk.n }) : t("calendar.walks", { count: d.walk.n, min: num(minutes) })] as [string, string]] : []),
    ...(d?.food ? [[t("calendar.calories"), d.food.unknownKcal ? t("marks.unknownKcal") : t("marks.kcal", { kcal: num(d.food.kcal) })] as [string, string]] : []),
    ...(weight !== null ? [[t("calendar.weight"), num(weight, 1)] as [string, string]] : []),
    ...RATES.flatMap((r): [string, string][] => {
      const v = metricValue(d, { kind: r });
      return v === null ? [] : [[t(`calendar.${r}`), num(v)]];
    }),
  ];
  const medName = (id: string) => data.medications.find((m) => m.id === id)?.name ?? t("factor.deletedMed");

  return (
    <div className="space-y-3">
      <MarkDay day={day} marked={!!d?.marked} hasMeals={!!d?.food} />
      {values.length > 0 && (
        <dl className="divide-y divide-line text-sm">
          {values.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-1.5">
              <dt className="min-w-0 break-words text-muted">{k}</dt>
              <dd className="font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <h3 className="text-sm font-bold">{t("calendar.entries")}</h3>
      {events === undefined && <p className="text-sm text-muted">{t("common.loading")}</p>}
      {events?.length === 0 && <p className="text-sm text-muted">{t("calendar.nothing")}</p>}
      <ul className="-mx-2">
        {events?.map((e) => <EventRow key={e._id} e={e} medName={medName} onClick={() => setEditing(e)} />)}
      </ul>
      <EventSheet open={editing !== null} onClose={() => setEditing(null)} event={editing ?? undefined} past />
    </div>
  );
}
