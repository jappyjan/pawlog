import { useMemo, useState } from "react";
import { useMutation } from "convex/react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Archive, ArchiveRestore, Minus, Plus, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { useApp } from "../lib/app";
import { errorMessage, fmt, fromLocalInput, toLocalInput, whenLabel } from "../lib/format";
import { axis, tooltipStyle } from "../lib/chart";
import {
  SEVERITIES,
  WINDOW_DAYS,
  bandOf,
  behaviourStats,
  fmtAvg,
  severityLabel,
  severityMeta,
  weekly,
  type Behaviour,
  type BehaviourLog,
  type Severity,
  type Trend,
} from "../lib/behaviours";

/** Add a behaviour, or see one behaviour's trend, add a past entry, review entries and edit it. */
export function BehaviourSheet({
  open,
  onClose,
  behaviour,
  logs,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  behaviour?: Behaviour;
  logs: BehaviourLog[];
  existing: string[];
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={behaviour ? behaviour.name : t("behaviours.new")}>
      {open && (
        <div className="space-y-6">
          {behaviour && <Progress behaviour={behaviour} logs={logs} />}
          {behaviour && !behaviour.archived && <AddEntry key={behaviour._id} behaviour={behaviour} />}
          {behaviour && <History logs={logs} />}
          <BehaviourForm key={behaviour?._id ?? "new"} behaviour={behaviour} onDone={onClose} />
          {!behaviour && <QuickAdd existing={existing} onAdded={onClose} />}
        </div>
      )}
    </Sheet>
  );
}

/** "Better" is shown green with a downward arrow: lower severity is the goal. */
export function TrendBadge({ trend, previous }: { trend: Trend; previous: number | null }) {
  const { t } = useTranslation();
  if (!trend || previous === null) return null;
  const cls =
    trend === "better" ? "text-emerald-600 dark:text-emerald-400" : trend === "worse" ? "text-red-600 dark:text-red-400" : "text-muted";
  const Icon = trend === "better" ? TrendingDown : trend === "worse" ? TrendingUp : Minus;
  return (
    <span className={`flex items-center justify-end gap-1 text-xs font-semibold ${cls}`}>
      <Icon className="size-3.5" aria-hidden />
      {t(`behaviours.trend.${trend}`, { avg: fmtAvg(previous) })}
    </span>
  );
}

/** One bar per day of the last two weeks, coloured by that day's worst; faint where nothing was noted. */
export function DayStrip({ strip }: { strip: { day: number; severity: Severity | null }[] }) {
  const { t } = useTranslation();
  const label = strip.map((d) => `${fmt(d.day, "EEE d")}: ${d.severity === null ? "–" : severityLabel(d.severity)}`).join(", ");
  return (
    <div className="mt-3 flex gap-1" role="img" aria-label={t("behaviours.stripLabel", { list: label })}>
      {strip.map((d) => (
        <span key={d.day} className={`h-2 flex-1 rounded-full ${d.severity === null ? "bg-line" : severityMeta[d.severity].dot}`} />
      ))}
    </div>
  );
}

function Progress({ behaviour, logs }: { behaviour: Behaviour; logs: BehaviourLog[] }) {
  const { t } = useTranslation();
  const s = behaviourStats(logs);
  const weeks = useMemo(() => weekly(logs), [logs]);
  const withData = weeks.filter((w) => w.avg !== null).length;

  return (
    <section className="space-y-4">
      <dl className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-bg py-2">
          <dd className="text-xl font-extrabold tabular-nums">{s.current !== null ? `${fmtAvg(s.current)} / 3` : "–"}</dd>
          <dt className="text-xs text-muted">{t("behaviours.avgDays", { count: WINDOW_DAYS })}</dt>
        </div>
        <div className="rounded-xl bg-bg py-2">
          <dd className="text-xl font-extrabold">{s.current !== null ? severityLabel(bandOf(s.current)) : "–"}</dd>
          <dt className="text-xs text-muted">{t("behaviours.observedDays", { count: s.observedDays, of: WINDOW_DAYS })}</dt>
        </div>
      </dl>
      {s.trend && (
        <div className="-mt-2 flex justify-center">
          <TrendBadge trend={s.trend} previous={s.previous} />
        </div>
      )}
      {s.total > 0 && <DayStrip strip={s.strip} />}

      <div>
        <p className="text-sm font-semibold text-muted">{t("behaviours.chart")}</p>
        {withData > 1 ? (
          <div className="h-40" role="img" aria-label={t("behaviours.chartLabel", { name: behaviour.name })}>
            <ResponsiveContainer>
              <LineChart data={weeks} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--color-line)" />
                <ReferenceArea y1={0} y2={0.5} fill="#10b981" fillOpacity={0.12} />
                <XAxis dataKey="week" tickFormatter={(v) => fmt(Number(v), "d MMM")} interval={2} {...axis} />
                <YAxis domain={[0, 3]} ticks={[0, 1, 2, 3]} tickFormatter={(v) => severityLabel(v as Severity)} width={72} {...axis} />
                <Tooltip
                  {...tooltipStyle}
                  labelFormatter={(v) => t("behaviours.weekOf", { date: fmt(Number(v), "d MMM") })}
                  formatter={(v, _n, p) => [
                    v == null ? "–" : `${fmtAvg(Number(v))} / 3 · ${t("behaviours.seenDays", { count: p.payload.seen, of: p.payload.observed })}`,
                    "",
                  ]}
                />
                <Line type="monotone" dataKey="avg" connectNulls stroke="var(--color-brand)" strokeWidth={2} dot={{ r: 3.5, fill: "var(--color-brand)", stroke: "var(--color-card)", strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-1 text-sm text-muted">{t("behaviours.chartEmpty")}</p>
        )}
      </div>
    </section>
  );
}

/** Note an observation with a time and a comment, e.g. last night's scratching. */
function AddEntry({ behaviour }: { behaviour: Behaviour }) {
  const { t } = useTranslation();
  const log = useMutation(api.behaviours.log);
  const toast = useToast();
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [when, setWhen] = useState(() => toLocalInput(Date.now()));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (severity === null) return;
        setBusy(true);
        try {
          await log({ behaviourId: behaviour._id, severity, at: fromLocalInput(when), notes });
          toast({ text: t("behaviours.logged", { name: behaviour.name, severity: severityLabel(severity) }) });
          setSeverity(null);
          setNotes("");
          setWhen(toLocalInput(Date.now()));
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset>
        <legend className="label">{t("behaviours.addEntry")}</legend>
        <div className="grid grid-cols-4 gap-2">
          {SEVERITIES.map((sev) => (
            <button
              key={sev}
              type="button"
              aria-pressed={severity === sev}
              className={`flex min-w-0 flex-col items-center rounded-xl px-1 py-2 text-xs font-semibold transition ${severityMeta[sev].btn} ${
                severity === sev ? "ring-2 ring-current" : severity !== null ? "opacity-50" : ""
              }`}
              onClick={() => setSeverity(sev)}
            >
              <span className="text-lg" aria-hidden>{severityMeta[sev].emoji}</span>
              <span className="max-w-full truncate">{severityLabel(sev)}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          type="datetime-local"
          aria-label={t("log.when")}
          className="input"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          required
        />
        <input aria-label={t("common.notes")} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("behaviours.entryNotesPh")} />
      </div>
      <button className="btn-soft w-full" disabled={busy || severity === null}>
        <Plus className="size-4" /> {t("behaviours.addEntryBtn")}
      </button>
    </form>
  );
}

function History({ logs }: { logs: BehaviourLog[] }) {
  const { t } = useTranslation();
  const removeLog = useMutation(api.behaviours.removeLog);
  const recent = [...logs].sort((a, b) => b.at - a.at).slice(0, 15);
  if (!recent.length) return null;
  return (
    <section>
      <p className="text-sm font-semibold text-muted">{t("behaviours.history")}</p>
      <ul className="divide-y divide-line">
        {recent.map((l) => (
          <li key={l._id} className="flex items-center gap-3 py-2">
            <span aria-hidden>{severityMeta[l.severity].emoji}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{severityLabel(l.severity)}</span>
              <span className="block text-xs text-muted">{whenLabel(l.at)}{l.notes && ` · ${l.notes}`}</span>
            </span>
            <button
              type="button"
              className="btn-ghost size-9 shrink-0 p-0 text-muted"
              aria-label={t("behaviours.removeEntry", { when: whenLabel(l.at) })}
              onClick={() => void removeLog({ logId: l._id })}
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BehaviourForm({ behaviour, onDone }: { behaviour?: Behaviour; onDone: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const create = useMutation(api.behaviours.create);
  const update = useMutation(api.behaviours.update);
  const setArchived = useMutation(api.behaviours.setArchived);
  const remove = useMutation(api.behaviours.remove);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const fields = { name: String(fd.get("name") ?? ""), notes: String(fd.get("notes") ?? "") };
        setBusy(true);
        try {
          if (behaviour) await update({ behaviourId: behaviour._id, ...fields });
          else await create({ dogId: dog._id, ...fields });
          toast({ text: behaviour ? t("common.saved") : t("behaviours.added", { name: fields.name.trim() }) });
          onDone();
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        } finally {
          setBusy(false);
        }
      }}
    >
      {behaviour && <p className="text-sm font-semibold text-muted">{t("behaviours.edit")}</p>}
      <div>
        <label className="label" htmlFor="bh-name">{t("common.name")} *</label>
        <input id="bh-name" name="name" className="input" defaultValue={behaviour?.name} required autoFocus={!behaviour} placeholder={t("behaviours.namePh")} />
      </div>
      <div>
        <label className="label" htmlFor="bh-notes">{t("common.notes")}</label>
        <input id="bh-notes" name="notes" className="input" defaultValue={behaviour?.notes} placeholder={t("behaviours.notesPh")} />
      </div>

      <div className="flex flex-wrap gap-2">
        {behaviour && (
          <>
            <button
              type="button"
              className="btn-ghost"
              onClick={async () => {
                await setArchived({ behaviourId: behaviour._id, archived: !behaviour.archived });
                toast({ text: behaviour.archived ? t("behaviours.restored") : t("behaviours.archivedToast") });
                onDone();
              }}
            >
              {behaviour.archived ? <><ArchiveRestore className="size-4" /> {t("behaviours.restore")}</> : <><Archive className="size-4" /> {t("behaviours.archive")}</>}
            </button>
            <button
              type="button"
              className="btn-danger"
              aria-label={t("common.delete")}
              onClick={async () => {
                if (!confirm(t("behaviours.deleteConfirm", { name: behaviour.name }))) return;
                await remove({ behaviourId: behaviour._id });
                onDone();
              }}
            >
              <Trash2 className="size-4" />
            </button>
          </>
        )}
        <button className="btn-primary flex-1" disabled={busy}>{behaviour ? t("common.save") : t("behaviours.add")}</button>
      </div>
    </form>
  );
}

const SUGGESTIONS = ["lickingPaws", "scratching", "chewingPaws", "headShaking", "scooting", "lickingLips", "eatingGrass", "restless"] as const;

/** One-tap chips for common behaviours this dog doesn't track yet. */
export function QuickAdd({ existing, onAdded }: { existing: string[]; onAdded?: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const create = useMutation(api.behaviours.create);
  const toast = useToast();
  const have = new Set(existing.map((n) => n.trim().toLowerCase()));
  const left = SUGGESTIONS.map((k) => t(`behaviours.suggest.${k}`)).filter((n) => !have.has(n.toLowerCase()));
  if (!left.length) return null;
  return (
    <div>
      <p className="label">{t("behaviours.quickAdd")}</p>
      <div className="flex flex-wrap gap-2">
        {left.map((name) => (
          <button
            key={name}
            type="button"
            className="chip"
            onClick={async () => {
              try {
                await create({ dogId: dog._id, name });
                toast({ text: t("behaviours.added", { name }) });
                onAdded?.();
              } catch (err) {
                toast({ text: errorMessage(err), error: true });
              }
            }}
          >
            <Plus className="size-3.5" /> {name}
          </button>
        ))}
      </div>
    </div>
  );
}
