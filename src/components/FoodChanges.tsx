import { useState } from "react";
import { useMutation } from "convex/react";
import { Pencil, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { FoodChangeSheet } from "./FoodChangeSheet";
import { useApp } from "../lib/app";
import { useDogData, type DogData } from "../lib/useDogData";
import { useRun } from "../lib/useSave";
import type { Marker, SwitchView } from "../lib/analysis/switches";
import { dayFull } from "../lib/labels";

/** Food switches found in the meals plus the ones added by hand. */
export function FoodChanges({ data }: { data: DogData }) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState<{ marker?: Marker } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [older, setOlder] = useState(false);
  // Markers added by hand stay editable however old they are.
  const list = [...data.switches, ...data.knownSwitches.filter((s) => s.source === "manual" && s.day < data.from)];

  return (
    <section className="card p-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{t("switches.title")}</h2>
        <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setSheet({})}>
          <Plus className="size-4" /> {t("switches.add")}
        </button>
      </div>
      {list.length === 0 && <p className="text-sm text-muted">{t("switches.empty")}</p>}
      <ul className="divide-y divide-line">
        {list.slice(0, showAll ? undefined : 3).map((s) => (
          <SwitchRow key={keyOf(s)} change={s} onEdit={(marker) => setSheet({ marker })} />
        ))}
      </ul>
      {!showAll && list.length > 3 && (
        <button type="button" className="mr-4 text-sm font-semibold text-brand" onClick={() => setShowAll(true)}>
          {t("switches.showAll", { n: list.length })}
        </button>
      )}
      {older ? (
        <Older before={data.from} />
      ) : (
        <button type="button" className="text-sm font-semibold text-brand" onClick={() => setOlder(true)}>
          {t("switches.older")}
        </button>
      )}
      <FoodChangeSheet open={sheet !== null} onClose={() => setSheet(null)} marker={sheet?.marker} />
    </section>
  );
}

const keyOf = (s: SwitchView) => (s.source === "manual" ? s.id : `${s.day}:${s.key}`);

/** Detected switches from before the card's range, loaded only when asked for. */
function Older({ before }: { before: string }) {
  const { t } = useTranslation();
  const data = useDogData({ all: true });
  if (!data) return <p className="mt-1 text-sm text-muted">{t("common.loading")}</p>;
  const list = data.switches.filter((s) => s.source === "detected" && s.day < before);
  if (!list.length) return <p className="mt-1 text-sm text-muted">{t("switches.noOlder")}</p>;
  return (
    <ul className="divide-y divide-line border-t border-line">
      {list.map((s) => (
        <SwitchRow key={keyOf(s)} change={s} />
      ))}
    </ul>
  );
}

function SwitchRow({ change: s, onEdit }: { change: SwitchView; onEdit?: (marker: Marker) => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const dismiss = useMutation(api.foodChanges.dismiss);
  const remove = useMutation(api.foodChanges.remove);
  const run = useRun();
  const dismissed = s.source === "detected" && s.dismissedId;
  return (
    <li className={`flex items-center justify-between gap-2 py-2.5 ${dismissed ? "opacity-60" : ""}`}>
      <span className="min-w-0">
        <span className="block break-words font-semibold">{s.previous ? t("switches.arrow", { from: s.previous, to: s.foodName }) : s.foodName}</span>
        <span className="block text-sm text-muted">
          {s.approximate ? t("switches.approx", { date: dayFull(s.day) }) : dayFull(s.day)} · {t(s.source === "manual" ? "switches.manual" : "switches.detected")}
          {dismissed && ` · ${t("switches.dismissed")}`}
          {s.source === "manual" && s.note && ` · ${s.note}`}
        </span>
      </span>
      {s.source === "manual" ? (
        <button type="button" className="chip shrink-0 text-xs" onClick={() => onEdit?.(s)}>
          <Pencil className="size-3.5" aria-hidden /> {t("switches.edit")}
        </button>
      ) : (
        <button
          type="button"
          className="chip shrink-0 text-xs"
          onClick={() => run(() => (s.dismissedId ? remove({ changeId: s.dismissedId as Id<"foodChanges"> }) : dismiss({ dogId: dog._id, day: s.day, key: s.key })))}
        >
          {t(s.dismissedId ? "switches.restore" : "switches.dismiss")}
        </button>
      )}
    </li>
  );
}
