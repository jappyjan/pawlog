import { useState } from "react";
import { useMutation, type useQuery } from "convex/react";
import { Plus, X } from "lucide-react";
import { addDays, addMonths, format } from "date-fns";
import { api } from "../../convex/_generated/api";
import { EARLIEST_DAY } from "../../convex/limits";
import { Sheet } from "./Sheet";
import { useApp } from "../lib/app";
import { useToast } from "./Toast";
import { errorMessage, tz } from "../lib/format";
import { useTranslation } from "react-i18next";

type Repeat = "daily" | "weekly" | "monthly" | "everyNDays";
export type Med = NonNullable<ReturnType<typeof useQuery<typeof api.medications.list>>>[number];

/** A course runs through the whole end day, in local time. */
const courseEnd = (endsOn: string) => ({ endsOn, endsAt: new Date(`${endsOn}T23:59:59.999`).getTime() });

/** Add a medication, or edit one (`med`). */
export function MedicationSheet({ open, onClose, med }: { open: boolean; onClose: () => void; med?: Med }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={med ? t("meds.editTitle", { name: med.name }) : t("meds.newTitle")}>
      {open && (med ? <EditForm key={med._id} med={med} onDone={onClose} /> : <NewForm onDone={onClose} />)}
    </Sheet>
  );
}

function EditForm({ med, onDone }: { med: Med; onDone: () => void }) {
  const update = useMutation(api.medications.update);
  const toast = useToast();
  const { t } = useTranslation();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const endsOn = String(fd.get("end") ?? "");
        try {
          await update({
            medicationId: med._id,
            name: String(fd.get("name")),
            dosage: String(fd.get("dosage")),
            notes: String(fd.get("notes")),
            end: endsOn ? courseEnd(endsOn) : null,
            startedOn: String(fd.get("startedOn") ?? "") || null,
          });
          toast({ text: t("common.saved") });
          onDone();
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        }
      }}
    >
      <BasicFields med={med} />
      <div>
        <label className="label" htmlFor="m-end">{t("meds.until")}</label>
        <input id="m-end" name="end" type="date" className="input" defaultValue={med.endsOn} />
        <p className="mt-1 text-xs text-muted">{t("meds.untilHint")}</p>
      </div>
      <button className="btn-primary w-full">{t("common.save")}</button>
    </form>
  );
}

function BasicFields({ med }: { med?: Med }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="m-name">{t("common.name")} *</label>
          <input id="m-name" name="name" className="input" required placeholder={t("meds.namePh")} defaultValue={med?.name} />
        </div>
        <div>
          <label className="label" htmlFor="m-dose">{t("log.dose")}</label>
          <input id="m-dose" name="dosage" className="input" placeholder={t("meds.dosePh")} defaultValue={med?.dosage} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="m-notes">{t("common.notes")}</label>
        <input id="m-notes" name="notes" className="input" placeholder={t("meds.notesPh")} defaultValue={med?.notes} />
      </div>
      <div>
        <label className="label" htmlFor="m-started">{t("meds.startedOn")}</label>
        <input id="m-started" name="startedOn" type="date" className="input" defaultValue={med?.startedOn} min={EARLIEST_DAY} max={format(new Date(), "yyyy-MM-dd")} />
      </div>
    </>
  );
}

function NewForm({ onDone }: { onDone: () => void }) {
  const { dog } = useApp();
  const create = useMutation(api.medications.create);
  const toast = useToast();
  const { t } = useTranslation();
  const [remind, setRemind] = useState(true);
  const [times, setTimes] = useState<string[]>(["08:00"]);
  const [repeat, setRepeat] = useState<Repeat>("daily");
  const [start, setStart] = useState(() => format(new Date(), "yyyy-MM-dd"));

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const endsOn = String(fd.get("end") ?? "") || undefined;
        const endsAt = endsOn ? courseEnd(endsOn).endsAt : undefined;
        const intervalDays = Number(fd.get("intervalDays")) || undefined;
        const step = (d: Date) =>
          repeat === "daily" ? addDays(d, 1) : repeat === "weekly" ? addDays(d, 7) : repeat === "monthly" ? addMonths(d, 1) : addDays(d, intervalDays ?? 1);
        const firstDueAts = times.filter(Boolean).map((t) => {
          let d = new Date(`${start}T${t}`);
          while (d.getTime() < Date.now() - 60_000) d = step(d);
          return d.getTime();
        });
        if (remind && endsAt !== undefined && !firstDueAts.some((at) => at <= endsAt)) {
          toast({ text: t("meds.endTooEarly"), error: true });
          return;
        }
        try {
          await create({
            dogId: dog._id,
            name: String(fd.get("name")),
            dosage: String(fd.get("dosage")),
            notes: String(fd.get("notes")),
            startedOn: String(fd.get("startedOn") ?? "") || undefined,
            schedule: remind && firstDueAts.length ? { times, repeat, intervalDays, firstDueAts, timezone: tz(), endsOn, endsAt } : undefined,
          });
          toast({ text: t("meds.added") });
          onDone();
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        }
      }}
    >
      <BasicFields />

      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} className="size-5 accent-brand" />
        {t("meds.remind")}
      </label>

      {remind && (
        <div className="space-y-3 rounded-xl bg-bg p-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="m-repeat">{t("reminders.repeatLabel")}</label>
              <select id="m-repeat" className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
                <option value="daily">{t("meds.everyDay")}</option>
                <option value="weekly">{t("meds.everyWeek")}</option>
                <option value="monthly">{t("meds.everyMonth")}</option>
                <option value="everyNDays">{t("reminders.repeat.everyNDays")}</option>
              </select>
            </div>
            {repeat === "everyNDays" && (
              <div>
                <label className="label" htmlFor="m-n">{t("meds.everyNLabel")}</label>
                <input id="m-n" name="intervalDays" type="number" min={1} defaultValue={2} className="input" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="m-start">{t("meds.starting")}</label>
              <input id="m-start" name="start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="m-end">{t("meds.until")}</label>
              <input id="m-end" name="end" type="date" className="input" min={start} />
            </div>
          </div>
          <fieldset>
            <legend className="label">{t("meds.times")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {times.map((tm, i) => (
                <span key={i} className="flex items-center gap-1">
                  <input
                    type="time"
                    aria-label={t("meds.doseTime", { n: i + 1 })}
                    className="input w-28"
                    value={tm}
                    onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                  {times.length > 1 && (
                    <button type="button" className="btn-ghost size-8 p-0" aria-label={t("meds.removeTime")} onClick={() => setTimes(times.filter((_, j) => j !== i))}>
                      <X className="size-4" />
                    </button>
                  )}
                </span>
              ))}
              {repeat === "daily" && (
                <button type="button" className="chip" onClick={() => setTimes([...times, "20:00"])}>
                  <Plus className="size-4" /> {t("meds.addTime")}
                </button>
              )}
            </div>
          </fieldset>
        </div>
      )}
      <button className="btn-primary w-full">{t("meds.add")}</button>
    </form>
  );
}
