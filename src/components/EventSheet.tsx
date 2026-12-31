import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Link } from "react-router";
import { Check, NotebookPen, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { Sheet } from "./Sheet";
import { useApp } from "../lib/app";
import { eventLabel, eventTypeLabel, type EventType } from "../lib/events";
import { ago, errorMessage } from "../lib/format";
import { useStillHere } from "../lib/useStillHere";
import { customWhen, firstWhen, whenAt, type When } from "../lib/when";
import { itemText } from "../lib/nutrition";
import { useToast } from "./Toast";
import { WhenField } from "./WhenField";
import { StoolDetails, stoolArgs, useStool } from "./StoolDetails";
import { initialMeal, mealArgs, MealFields, type Meal } from "./MealFields";
import { TrialWarning } from "./TrialWarning";
import { VitalsFields } from "./VitalsFields";
import { ACT_DAYS } from "../lib/analysis/thresholds";
import { findingsIn } from "../lib/analysis/vitals";
import { findingText, vitalsDraft, vitalsOf } from "../lib/vitals";
import { useTrialCheck, useTrialWarningText } from "../lib/useTrialCheck";

/** What can be logged as an event: every type, with treats as their own choice. */
export type EntryKind = EventType | "treat";
const typeOf = (k: EntryKind): EventType => (k === "treat" ? "meal" : k);
const kindOf = (e: Doc<"events">): EntryKind => (e.type === "meal" && e.mealKind === "treat" ? "treat" : e.type);
export const kindLabel = (k: EntryKind, t: TFunction) => (k === "treat" ? t("events.treat") : eventTypeLabel(k));

/** Edits an `event`, or logs one kind that is already clear. Choosing a kind is what EntrySheet is for. */
export function EventSheet({
  open,
  onClose,
  initialType,
  event,
  past,
}: {
  open: boolean;
  onClose: () => void;
  initialType?: EventType;
  event?: Doc<"events">;
  /** Adding a past entry: start with the date/time field instead of "Now". */
  past?: boolean;
}) {
  const { t } = useTranslation();
  const kind = event ? kindOf(event) : initialType;
  return (
    <Sheet open={open} onClose={onClose} title={event ? t("log.edit", { what: eventLabel(event) }) : kind ? kindLabel(kind, t) : ""}>
      {open && kind && <EventForm key={event?._id ?? kind} kind={kind} event={event} past={past} onDone={onClose} />}
    </Sheet>
  );
}

/* ---------- The form for one type ---------- */

const NOTES_FIRST: EntryKind[] = ["vet", "symptom", "note"];

type FormProps = { kind: EntryKind; event?: Doc<"events">; past?: boolean; onDone: () => void };

/** What a form starts from. The entry dialog asks for it as it opens, so that a chosen form is there at once, also offline. */
export function useFormStart(load = true) {
  const { dog } = useApp();
  const args = load ? { dogId: dog._id } : "skip";
  return { last: useQuery(api.events.lastMeal, args), savedMeals: useQuery(api.meals.list, args), foods: useQuery(api.foods.all, load ? {} : "skip") };
}

function Loading() {
  const { t } = useTranslation();
  return <p className="py-2 text-sm text-muted" role="status">{t("common.loading")}</p>;
}

/** The form, once the foods and the last meal it starts from are here. */
export function EventForm(props: FormProps) {
  const { last, foods } = useFormStart();
  if (last === undefined || foods === undefined) return <Loading />;
  return <Fields {...props} meal0={initialMeal(props.event, last, foods, props.kind === "treat")} />;
}

function Fields({ kind, event, past, onDone, meal0 }: FormProps & { meal0: Meal }) {
  const { dog } = useApp();
  const toast = useToast();
  const { t } = useTranslation();
  const log = useMutation(api.events.log);
  const update = useMutation(api.events.update);
  const remove = useMutation(api.events.remove);
  const meds = useQuery(api.medications.list, kind === "medication" ? { dogId: dog._id } : "skip");
  const savedMeals = useQuery(api.meals.list, kind === "meal" && !event ? { dogId: dog._id } : "skip");
  const foods = useQuery(api.foods.all);
  const type = typeOf(kind);

  const [when, setWhen] = useState<When>(() => (event ? customWhen(event.at) : firstWhen(past)));
  const [pee, setPee] = useState(event?.pee ?? false);
  const [poop, setPoop] = useState(event?.poop ?? false);
  const [stool, setStool] = useStool(event);
  const [meal, setMeal] = useState(meal0);
  const [vitals, setVitals] = useState(() => vitalsDraft(event?.vitals));
  // null = untouched: new doses preselect the first active med and its dosage.
  const [medPick, setMedPick] = useState<string | null>(event ? (event.medicationId ?? "") : null);
  const [amountEdit, setAmountEdit] = useState<string | null>(event ? (event.amount ?? "") : null);
  const [notesOpen, setNotesOpen] = useState(NOTES_FIRST.includes(kind) || !!event?.notes);
  const [customMeal, setCustomMeal] = useState(false);
  const [busy, setBusy] = useState(false);

  const num = (v: FormDataEntryValue | null) => {
    const n = parseFloat(String(v ?? "").replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  };

  const here = useStillHere();
  const leave = () => here.current && onDone();
  const trialCheck = useTrialCheck();
  const warningText = useTrialWarningText();
  const done = (id: Id<"events">, what: string, warning?: string | null) => {
    toast({
      text: [t("log.logged", { what }), warning].filter(Boolean).join("\n"),
      long: !!warning,
      actions: [{ label: t("common.undo"), run: () => void remove({ eventId: id }) }],
    });
    navigator.vibrate?.(15);
    leave();
  };

  // Saved meals log in one tap; "Something else" opens the full meal form.
  const showSavedMeals = kind === "meal" && !event && !!savedMeals?.length && !customMeal;
  const activeMeds = meds?.filter((m) => m.active || m._id === medPick) ?? [];
  const medId = medPick ?? activeMeds[0]?._id ?? "";
  const amount = amountEdit ?? activeMeds.find((m) => m._id === medId)?.dosage ?? "";

  if (kind === "meal" && !event && savedMeals === undefined) return <Loading />;

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const check = type === "vitals" ? vitalsOf(vitals) : null;
        if (check && "problem" in check) {
          if (check.problem !== "empty") document.getElementById(`vit-${check.problem}`)?.focus();
          return toast({ text: t(check.problem === "empty" ? "errors.server.checkOne" : "errors.server.rate"), error: true });
        }
        const fields = {
          at: whenAt(when),
          notes: String(fd.get("notes") ?? event?.notes ?? ""),
          ...(type === "walk" && { durationMin: num(fd.get("durationMin")), distanceKm: num(fd.get("distanceKm")), pee, poop }),
          ...(((type === "walk" && poop) || type === "poop") && stoolArgs(stool)),
          ...(type === "weight" && { weightKg: num(fd.get("weightKg")) }),
          ...(check && { vitals: check.vitals }),
          ...(type === "meal" && mealArgs(meal, foods)),
          ...(type === "medication" && { amount, medicationId: medId ? (medId as Id<"medications">) : undefined }),
        };
        if (!Number.isFinite(fields.at)) return toast({ text: t("log.pickTime"), error: true });
        if (type === "weight" && !fields.weightKg) return toast({ text: t("log.enterWeight"), error: true });
        setBusy(true);
        try {
          if (event) {
            await update({ eventId: event._id, ...fields });
            toast({ text: t("common.saved") });
            leave();
          } else {
            const id = await log({ dogId: dog._id, type, ...fields });
            const items = type === "meal" ? mealArgs(meal, foods).items : [];
            // Not for a check from long ago that is only added now.
            const urgent = check && fields.at > Date.now() - ACT_DAYS * 86_400_000 && findingsIn(check.vitals).find((f) => f.urgent);
            done(id, kindLabel(kind, t), type === "meal" && meal.appetite !== "none" ? warningText(trialCheck(items, fields.at)) : urgent ? findingText(urgent.id) : null);
          }
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        } finally {
          setBusy(false);
        }
      }}
    >
      <WhenField value={when} onChange={setWhen} />

      {type === "walk" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ev-dur">{t("log.duration")}</label>
              <input id="ev-dur" name="durationMin" type="number" inputMode="numeric" min={1} className="input" defaultValue={event?.durationMin ?? 30} />
            </div>
            <div>
              <label className="label" htmlFor="ev-km">{t("walk.distance")}</label>
              <input id="ev-km" name="distanceKm" inputMode="decimal" className="input" defaultValue={event?.distanceKm ?? ""} placeholder={t("common.optional")} />
            </div>
          </div>
          <PottyToggles pee={pee} poop={poop} setPee={setPee} setPoop={setPoop} />
          {poop && <StoolDetails value={stool} onChange={setStool} />}
        </>
      )}

      {type === "poop" && <StoolDetails value={stool} onChange={setStool} />}

      {type === "weight" && (
        <div>
          <label className="label" htmlFor="ev-kg">{t("log.weightKg")}</label>
          <div className="relative">
            <input id="ev-kg" name="weightKg" inputMode="decimal" className="input py-4 pr-14 text-3xl font-extrabold tabular-nums" defaultValue={event?.weightKg ?? ""} placeholder="0.0" autoFocus required />
            <span className="pointer-events-none absolute inset-y-0 right-4 grid place-items-center text-lg font-semibold text-muted">kg</span>
          </div>
        </div>
      )}

      {type === "vitals" && <VitalsFields value={vitals} onChange={setVitals} at={whenAt(when)} />}

      {type === "medication" && (
        <>
          <fieldset>
            <legend className="label">{t("events.medication")}</legend>
            <div className="space-y-2" role="radiogroup">
              {activeMeds.map((m) => (
                <ChoiceCard
                  key={m._id}
                  on={medId === m._id}
                  onClick={() => {
                    setMedPick(m._id);
                    setAmountEdit(null);
                  }}
                  title={m.name}
                  sub={[m.dosage, t("today.lastDose", { ago: ago(m.lastDoseAt) })].filter(Boolean).join(" · ")}
                />
              ))}
              <ChoiceCard
                on={medId === ""}
                onClick={() => {
                  setMedPick("");
                  setAmountEdit(null);
                }}
                title={t("log.otherMed")}
              />
            </div>
            {meds?.length === 0 && (
              <p className="mt-2 text-sm text-muted">
                {t("today.noMeds")} <Link to="/health/meds" className="font-semibold text-brand" onClick={onDone}>{t("today.addMed")}</Link>
              </p>
            )}
          </fieldset>
          <div>
            <label className="label" htmlFor="ev-amt">{t("log.dose")}</label>
            <input id="ev-amt" className="input" value={amount} onChange={(e) => setAmountEdit(e.target.value)} placeholder={t("log.dosePh")} />
          </div>
        </>
      )}

      {type === "meal" &&
        (showSavedMeals ? (
          <div className="space-y-2">
            <p className="label">{t("today.whatEat", { name: dog.name })}</p>
            {savedMeals.map((m) => (
              <button
                key={m._id}
                type="button"
                disabled={busy}
                className="flex w-full items-center gap-3 rounded-2xl border border-line p-3 text-left transition active:scale-[.98] active:bg-brand-soft"
                onClick={async () => {
                  const at = whenAt(when);
                  if (!Number.isFinite(at)) return toast({ text: t("log.pickTime"), error: true });
                  setBusy(true);
                  try {
                    const id = await log({ dogId: dog._id, type: "meal", mealKind: "meal", mealName: m.name, items: m.items, at });
                    done(id, m.name, warningText(trialCheck(m.items, at)));
                  } catch (err) {
                    toast({ text: errorMessage(err), error: true });
                    setBusy(false);
                  }
                }}
              >
                <span className="text-2xl" aria-hidden>🍖</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{m.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {m.items.map(itemText).join(" + ")}
                    {m.kcal ? ` · ${m.kcal} kcal` : ""}
                  </span>
                  <TrialWarning check={trialCheck(m.items, whenAt(when))} compact />
                </span>
                <span className="btn-primary pointer-events-none px-3 py-1.5 text-sm">{t("foodPage.logNow")}</span>
              </button>
            ))}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button type="button" className="btn-soft" onClick={() => setCustomMeal(true)}>
                {t("today.somethingElse")}
              </button>
              <Link to="/food" className="btn-ghost" onClick={onDone}>
                {t("today.editMeals")}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <MealFields value={meal} onChange={setMeal} dogFood={dog.food} at={whenAt(when)} />
            {event?.amount && <p className="text-sm text-muted">{t("log.earlierNote")}: {event.amount}</p>}
          </>
        ))}

      {!showSavedMeals &&
        (notesOpen ? (
          <div>
            <label className="label" htmlFor="ev-notes">
              {type === "vet" ? t("log.vetNotes") : type === "symptom" ? t("log.symptoms") : t("common.notes")}
            </label>
            <textarea
              id="ev-notes"
              name="notes"
              rows={NOTES_FIRST.includes(kind) ? 4 : 2}
              className="input"
              defaultValue={event?.notes ?? ""}
              autoFocus={!event && kind === "note"}
            />
          </div>
        ) : (
          <button type="button" className="btn-ghost -ml-2 text-sm text-muted" onClick={() => setNotesOpen(true)}>
            <NotebookPen className="size-4" /> {t("log.addNote")}
          </button>
        ))}

      {!showSavedMeals && (
        <div className="sticky bottom-0 -mx-5 -mb-6 flex gap-2 border-t border-line bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {event && (
            <button
              type="button"
              className="btn-danger"
              aria-label={t("common.delete")}
              onClick={async () => {
                await remove({ eventId: event._id });
                toast({ text: t("common.deleted") });
                leave();
              }}
            >
              <Trash2 className="size-4" />
            </button>
          )}
          <button className="btn-primary flex-1 py-3.5 text-base" disabled={busy}>
            {event ? t("common.save") : t("log.logWhat", { what: kindLabel(kind, t) })}
          </button>
        </div>
      )}
    </form>
  );
}

function ChoiceCard({ on, onClick, title, sub }: { on: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition ${on ? "border-brand bg-brand-soft" : "border-line"}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {sub && <span className="block truncate text-sm text-muted">{sub}</span>}
      </span>
      <span className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-brand bg-brand text-white" : "border-line"}`} aria-hidden>
        {on && <Check className="size-4" />}
      </span>
    </button>
  );
}

export function PottyToggles({ pee, poop, setPee, setPoop }: { pee: boolean; poop: boolean; setPee: (b: boolean) => void; setPoop: (b: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-3">
      {[
        { on: pee, set: setPee, label: t("events.pee"), emoji: "💧" },
        { on: poop, set: setPoop, label: t("events.poop"), emoji: "💩" },
      ].map((b) => (
        <button
          key={b.label}
          type="button"
          aria-pressed={b.on}
          onClick={() => b.set(!b.on)}
          className={`flex items-center justify-center gap-2 rounded-xl border-2 py-3 font-semibold transition ${
            b.on ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-muted"
          }`}
        >
          <span className="text-xl" aria-hidden>{b.emoji}</span> {b.label} {b.on ? "✓" : ""}
        </button>
      ))}
    </div>
  );
}
