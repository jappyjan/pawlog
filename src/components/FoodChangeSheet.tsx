import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { TrialWarning } from "./TrialWarning";
import { useApp } from "../lib/app";
import { errorMessage } from "../lib/format";
import { useHouseholdDay } from "../lib/useDogData";
import { useTrialCheck, useTrialWarningText } from "../lib/useTrialCheck";
import { startOfDayIn } from "../lib/analysis/dates";
import type { Marker } from "../lib/analysis/switches";

/** Add or edit a "changed food" marker, for households that don't log foods per meal. */
export function FoodChangeSheet({ open, onClose, marker }: { open: boolean; onClose: () => void; marker?: Marker }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={marker ? t("switches.editTitle") : t("switches.add")}>
      {open && <Form key={marker?.id ?? "new"} marker={marker} onDone={onClose} />}
    </Sheet>
  );
}

function Form({ marker, onDone }: { marker?: Marker; onDone: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const toast = useToast();
  const { today, timeZone } = useHouseholdDay();
  const foods = useQuery(api.foods.list);
  const add = useMutation(api.foodChanges.add);
  const update = useMutation(api.foodChanges.update);
  const remove = useMutation(api.foodChanges.remove);
  const check = useTrialCheck();
  const warningText = useTrialWarningText();
  const [day, setDay] = useState(marker?.day ?? today);
  const [foodId, setFoodId] = useState(marker?.foodId ?? "");
  const [name, setName] = useState(marker && !marker.foodId ? marker.foodName : "");

  const food = foods?.find((f) => f._id === foodId);
  // Only a linked, tagged food can be judged against the trial.
  const warning = food?.ingredients ? check([{ foodId: food._id, name: food.name }], startOfDayIn(day || today, timeZone) + 12 * 3600_000) : null;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const fields = {
          day,
          foodId: food ? (food._id as Id<"foods">) : undefined,
          foodName: food ? food.name : name,
          previous: String(fd.get("previous") ?? ""),
          note: String(fd.get("note") ?? ""),
        };
        try {
          if (marker) await update({ changeId: marker.id as Id<"foodChanges">, ...fields });
          else await add({ dogId: dog._id, ...fields });
          toast({ text: [t("common.saved"), warningText(warning)].filter(Boolean).join(" · "), long: !!warning });
          onDone();
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        }
      }}
    >
      <div>
        <label className="label" htmlFor="fc-day">{t("switches.date")}</label>
        <input id="fc-day" type="date" className="input" value={day} max={today} onChange={(e) => setDay(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <label className="label" htmlFor="fc-food">{t("switches.newFood")}</label>
        <select id="fc-food" className="input" value={food ? foodId : ""} onChange={(e) => setFoodId(e.target.value)}>
          <option value="">{t("switches.otherFood")}</option>
          {foods?.filter((f) => !f.archived || f._id === foodId).map((f) => (
            <option key={f._id} value={f._id}>
              {f.name}
              {f.brand ? ` · ${f.brand}` : ""}
            </option>
          ))}
        </select>
        {!food && <input className="input" aria-label={t("meal.foodName")} placeholder={t("meal.foodName")} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />}
        <TrialWarning check={warning} />
      </div>
      <div>
        <label className="label" htmlFor="fc-prev">{t("switches.previous")}</label>
        <input id="fc-prev" name="previous" className="input" defaultValue={marker?.previous} maxLength={100} placeholder={t("common.optional")} />
      </div>
      <div>
        <label className="label" htmlFor="fc-note">{t("switches.note")}</label>
        <input id="fc-note" name="note" className="input" defaultValue={marker?.note} maxLength={500} placeholder={t("common.optional")} />
      </div>
      <div className="flex gap-2">
        {marker && (
          <button
            type="button"
            className="btn-danger"
            aria-label={t("common.delete")}
            onClick={async () => {
              await remove({ changeId: marker.id as Id<"foodChanges"> });
              toast({ text: t("common.deleted") });
              onDone();
            }}
          >
            <Trash2 className="size-4" />
          </button>
        )}
        <button className="btn-primary flex-1">{t("common.save")}</button>
      </div>
    </form>
  );
}
