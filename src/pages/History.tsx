import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { usePaginatedQuery, useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import { EARLIEST_DAY } from "../../convex/limits";
import { useApp } from "../lib/app";
import { EVENT_META, eventTypeLabel, type EventType } from "../lib/events";
import { historyDays } from "../lib/dayLog";
import { dayLabel, fmt } from "../lib/format";
import { EntrySheet } from "../components/entry/EntrySheet";
import { EditLogSheets } from "../components/log/EditLogSheets";
import { LogRows, type LogEntry } from "../components/log/LogRows";
import { useTranslation } from "react-i18next";
import { MarkDay } from "../components/MarkDay";
import { useNow } from "../lib/useNow";
import { useTracked } from "../lib/useTracked";

const Calendar = lazy(() => import("../components/calendar/Calendar").then((m) => ({ default: m.Calendar })));

const TYPES = ["walk", "pee", "poop", "meal", "medication", "weight", "vitals", "vet", "symptom", "note"] as const satisfies EventType[];
const FILTERS = ["behaviour", "training", ...TYPES] as const;
type Filter = (typeof FILTERS)[number];
/** Behaviour and training are all loaded at once; so many days of them are shown at a time. */
const OWN_DAYS = 14;

export function History() {
  const { t } = useTranslation();
  const { dog } = useApp();
  const [params, setParams] = useSearchParams();
  const calendar = params.get("view") === "calendar";
  const toggle = (
    <div className="flex gap-2" role="group" aria-label={t("calendar.view")}>
      {[false, true].map((c) => (
        <button key={String(c)} type="button" aria-pressed={calendar === c} className={`chip ${calendar === c ? "chip-on" : ""}`} onClick={() => setParams(c ? { view: "calendar" } : {}, { replace: true })}>
          {t(c ? "calendar.calendar" : "calendar.list")}
        </button>
      ))}
    </div>
  );
  if (!calendar) return <List toggle={toggle} />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">{t("nav.history")}</h1>
      {toggle}
      <Suspense fallback={<p className="text-muted">{t("common.loading")}</p>}>
        <Calendar key={dog._id} />
      </Suspense>
    </div>
  );
}

function List({ toggle }: { toggle: ReactNode }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const now = useNow(60_000);
  // The filter lives in the address, so other pages can link to it.
  const [params, setParams] = useSearchParams();
  const filter: Filter | undefined = FILTERS.find((f) => f === params.get("only"));
  const own = filter === "behaviour" || filter === "training" ? filter : null;
  const type = own ? undefined : (filter as EventType | undefined);
  const [ownDays, setOwnDays] = useState(OWN_DAYS);
  const [sheet, setSheet] = useState<{ event?: Doc<"events"> } | null>(null);
  const [edit, setEdit] = useState<LogEntry | null>(null);
  const tracked = useTracked();
  const meds = useQuery(api.medications.list, { dogId: dog._id });
  const { results, status, loadMore } = usePaginatedQuery(api.events.list, own ? "skip" : { dogId: dog._id, type }, { initialNumItems: 50 });
  const medName = (id: string) => meds && (meds.find((m) => m._id === id)?.name ?? t("factor.deletedMed"));

  const loading = (!own && status === "LoadingFirstPage") || (!type && !tracked.loaded);
  const all = useMemo(
    () =>
      historyDays({
        events: own ? [] : results,
        behaviour: !filter || own === "behaviour" ? tracked.behaviourLogs : [],
        training: !filter || own === "training" ? tracked.trainingLogs : [],
        exhausted: !!own || status === "Exhausted",
      }),
    [results, status, tracked, filter, own],
  );
  const days = loading ? [] : own ? all.slice(0, ownDays) : all;
  const dayKey = (ts: number) => fmt(ts, "yyyy-MM-dd");
  // Only for days that can be marked: the query fails for a mistyped year ("0202"), and that would blank the page.
  const from = days.length ? dayKey(days.at(-1)!.day) : EARLIEST_DAY;
  const range = { from: from < EARLIEST_DAY ? EARLIEST_DAY : from, to: days.length ? dayKey(Math.min(days[0].day, now)) : "" };
  const marks = useQuery(api.dayMarks.list, !filter && range.from <= range.to ? { dogId: dog._id, ...range } : "skip");
  const pick = (f?: Filter) => {
    setOwnDays(OWN_DAYS);
    setParams(f ? { only: f } : {}, { replace: true });
  };
  // A filter from the address may be far to the right; only the row is scrolled, not the page.
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = chips.current;
    const on = row?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [filter]);
  const label = (f: Filter) => (f === "behaviour" ? `🐾 ${t("entry.behaviour")}` : f === "training" ? `🎓 ${t("training.title")}` : `${EVENT_META[f].emoji} ${eventTypeLabel(f)}`);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="min-w-0 text-2xl font-extrabold">{t("nav.history")}</h1>
        <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setSheet({})}>
          <Plus className="size-4" /> {t("history.addPast")}
        </button>
      </div>
      {toggle}
      <div ref={chips} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {[undefined, ...FILTERS].map((f) => (
          <button key={f ?? "all"} type="button" onClick={() => pick(f)} className={`chip shrink-0 ${filter === f ? "chip-on" : ""}`} aria-pressed={filter === f}>
            {f ? label(f) : t("history.all")}
          </button>
        ))}
      </div>

      {loading && <p className="text-muted">{t("common.loading")}</p>}
      {!loading && days.length === 0 && <p className="card p-6 text-center text-muted">{t("history.empty")}</p>}

      {days.map((d) => {
        const hasMeals = d.events.some((e) => e.type === "meal");
        return (
          <section key={d.day} className="card p-2">
            <h2 className="flex justify-between gap-2 px-2 pb-1 pt-2 text-sm font-bold text-muted">
              <span>{dayLabel(d.day)}</span>
              <span className="font-medium">{summary(d.events)}</span>
            </h2>
            {/* Neither a filtered list nor a day that is only partly loaded can tell that a day has no meals. */}
            {!filter && marks && d.day <= now && dayKey(d.day) >= EARLIEST_DAY && (d.complete || hasMeals) && (
              <div className="px-2 pb-1">
                <MarkDay day={dayKey(d.day)} marked={marks.includes(dayKey(d.day))} hasMeals={hasMeals} />
              </div>
            )}
            <LogRows events={d.events} behaviour={d.behaviour} training={d.training} tracked={tracked} medName={medName} onOpen={(x) => ("event" in x ? setSheet(x) : setEdit(x))} />
          </section>
        );
      })}

      {(own ? all.length > ownDays : status === "CanLoadMore") && !loading && (
        <button type="button" className="btn-ghost w-full" onClick={() => (own ? setOwnDays((n) => n + OWN_DAYS) : loadMore(50))}>{t("history.loadMore")}</button>
      )}
      {!own && status === "LoadingMore" && <p className="text-center text-muted">{t("common.loading")}</p>}

      <EntrySheet tracked={tracked} open={sheet !== null} onClose={() => setSheet(null)} event={sheet?.event} past />
      <EditLogSheets entry={edit} tracked={tracked} onClose={() => setEdit(null)} />
    </div>
  );
}

function summary(items: Doc<"events">[]) {
  const walks = items.filter((e) => e.type === "walk");
  const pee = items.filter((e) => e.type === "pee" || e.pee).length;
  const poop = items.filter((e) => e.type === "poop" || e.poop).length;
  const kcal = items.reduce((s, e) => s + (e.type === "meal" ? (e.kcal ?? 0) : 0), 0);
  return [walks.length && `🦮 ${walks.length}`, pee && `💧 ${pee}`, poop && `💩 ${poop}`, kcal && `🍖 ${kcal.toLocaleString()} kcal`].filter(Boolean).join("  ");
}
