import { useMemo, useState } from "react";
import { useMutation } from "convex/react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Archive, ArchiveRestore, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { useApp } from "../lib/app";
import { errorMessage, fmt, whenLabel } from "../lib/format";
import { axis, tooltipStyle } from "../lib/chart";
import { commandStats, resultMeta, weekly, type TrainingCommand, type TrainingLog, resultLabel } from "../lib/training";

/** Add a command, or see one command's progress, its recent tries and edit it. */
export function CommandSheet({
  open,
  onClose,
  command,
  logs,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  command?: TrainingCommand;
  logs: TrainingLog[];
  existing: string[];
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={command ? command.name : t("training.new")}>
      {open && (
        <div className="space-y-6">
          {command && <Progress command={command} logs={logs} />}
          <CommandForm key={command?._id ?? "new"} command={command} onDone={onClose} />
          {!command && <QuickAdd existing={existing} onAdded={onClose} />}
        </div>
      )}
    </Sheet>
  );
}

function Progress({ command, logs }: { command: TrainingCommand; logs: TrainingLog[] }) {
  const { t } = useTranslation();
  const removeLog = useMutation(api.training.removeLog);
  const s = commandStats(logs);
  const weeks = useMemo(() => weekly(logs), [logs]);
  const withData = weeks.filter((w) => w.pct !== null).length;
  const recent = logs.slice(-15).reverse();

  return (
    <section className="space-y-4">
      <dl className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-bg py-2">
          <dd className="text-xl font-extrabold tabular-nums">{s.current !== null ? `${s.current}%` : "–"}</dd>
          <dt className="text-xs text-muted">
            {t("training.reliability")}
            {s.tries > 0 && ` · ${t("training.lastTries", { count: s.recent.length })}`}
          </dt>
        </div>
        <div className="rounded-xl bg-bg py-2">
          <dd className="text-xl font-extrabold">{t(`training.level.${s.level}`)}</dd>
          <dt className="text-xs text-muted">{t("training.triesTotal", { count: s.tries })}</dt>
        </div>
      </dl>

      <div>
        <p className="text-sm font-semibold text-muted">{t("training.chart")}</p>
        {withData > 1 ? (
          <div className="h-40" role="img" aria-label={t("training.chartLabel", { name: command.name })}>
            <ResponsiveContainer>
              <LineChart data={weeks} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
                <CartesianGrid vertical={false} stroke="var(--color-line)" />
                <ReferenceArea y1={85} y2={100} fill="#10b981" fillOpacity={0.12} />
                <XAxis dataKey="week" tickFormatter={(v) => fmt(Number(v), "d MMM")} interval={2} {...axis} />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} {...axis} />
                <Tooltip
                  {...tooltipStyle}
                  labelFormatter={(v) => t("training.weekOf", { date: fmt(Number(v), "d MMM") })}
                  formatter={(v, _n, p) => [v == null ? "–" : `${v}% · ${t("training.triesTotal", { count: p.payload.tries })}`, ""]}
                />
                <Line type="monotone" dataKey="pct" connectNulls stroke="var(--color-brand)" strokeWidth={2} dot={{ r: 3.5, fill: "var(--color-brand)", stroke: "var(--color-card)", strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-1 text-sm text-muted">{t("training.chartEmpty")}</p>
        )}
      </div>

      {recent.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-muted">{t("training.history")}</p>
          <ul className="divide-y divide-line">
            {recent.map((l) => (
              <li key={l._id} className="flex items-center gap-3 py-2">
                <span aria-hidden>{resultMeta[l.result].emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{resultLabel(l.result)}</span>
                  <span className="block text-xs text-muted">{whenLabel(l.at)}{l.notes && ` · ${l.notes}`}</span>
                </span>
                <button
                  type="button"
                  className="btn-ghost size-9 shrink-0 p-0 text-muted"
                  aria-label={t("training.removeTry", { when: whenLabel(l.at) })}
                  onClick={() => void removeLog({ logId: l._id })}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function CommandForm({ command, onDone }: { command?: TrainingCommand; onDone: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const create = useMutation(api.training.create);
  const update = useMutation(api.training.update);
  const setArchived = useMutation(api.training.setArchived);
  const remove = useMutation(api.training.remove);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const fields = { name: String(fd.get("name") ?? ""), cue: String(fd.get("cue") ?? ""), notes: String(fd.get("notes") ?? "") };
        setBusy(true);
        try {
          if (command) await update({ commandId: command._id, ...fields });
          else await create({ dogId: dog._id, ...fields });
          toast({ text: command ? t("common.saved") : t("training.added", { name: fields.name.trim() }) });
          onDone();
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <label className="label" htmlFor="tc-name">{t("common.name")} *</label>
        <input id="tc-name" name="name" className="input" defaultValue={command?.name} required autoFocus={!command} placeholder={t("training.namePh")} />
      </div>
      <div>
        <label className="label" htmlFor="tc-cue">{t("training.cue")}</label>
        <input id="tc-cue" name="cue" className="input" defaultValue={command?.cue} placeholder={t("training.cuePh")} />
      </div>
      <div>
        <label className="label" htmlFor="tc-notes">{t("common.notes")}</label>
        <input id="tc-notes" name="notes" className="input" defaultValue={command?.notes} placeholder={t("training.notesPh")} />
      </div>

      <div className="flex flex-wrap gap-2">
        {command && (
          <>
            <button
              type="button"
              className="btn-ghost"
              onClick={async () => {
                await setArchived({ commandId: command._id, archived: !command.archived });
                toast({ text: command.archived ? t("training.restored") : t("training.archivedToast") });
                onDone();
              }}
            >
              {command.archived ? <><ArchiveRestore className="size-4" /> {t("training.restore")}</> : <><Archive className="size-4" /> {t("training.archive")}</>}
            </button>
            <button
              type="button"
              className="btn-danger"
              aria-label={t("common.delete")}
              onClick={async () => {
                if (!confirm(t("training.deleteConfirm", { name: command.name }))) return;
                await remove({ commandId: command._id });
                onDone();
              }}
            >
              <Trash2 className="size-4" />
            </button>
          </>
        )}
        <button className="btn-primary flex-1" disabled={busy}>{command ? t("common.save") : t("training.add")}</button>
      </div>
    </form>
  );
}

const SUGGESTIONS = ["sit", "down", "stay", "come", "heel", "leaveIt", "dropIt", "wait", "place", "paw"] as const;

/** One-tap chips for common commands this dog doesn't have yet. */
export function QuickAdd({ existing, onAdded }: { existing: string[]; onAdded?: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const create = useMutation(api.training.create);
  const toast = useToast();
  const have = new Set(existing.map((n) => n.trim().toLowerCase()));
  const left = SUGGESTIONS.map((k) => t(`training.suggest.${k}`)).filter((n) => !have.has(n.toLowerCase()));
  if (!left.length) return null;
  return (
    <div>
      <p className="label">{t("training.quickAdd")}</p>
      <div className="flex flex-wrap gap-2">
        {left.map((name) => (
          <button
            key={name}
            type="button"
            className="chip"
            onClick={async () => {
              try {
                await create({ dogId: dog._id, name });
                toast({ text: t("training.added", { name }) });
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
