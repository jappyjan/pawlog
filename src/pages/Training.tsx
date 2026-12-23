import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { startOfWeek } from "date-fns";
import { ChevronDown, ChevronRight, Plus, TrendingDown, TrendingUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useApp } from "../lib/app";
import { ago, errorMessage } from "../lib/format";
import { useNow } from "../lib/useNow";
import { PageHeader } from "../components/PageHeader";
import { useToast } from "../components/Toast";
import { useBack } from "../lib/useBack";
import { CommandSheet, QuickAdd } from "../components/CommandSheet";
import { RESULTS, commandStats, levelClass, resultLabel, resultMeta, type TrainingCommand, type TrainingLog } from "../lib/training";

/** Commands the dog is learning, with one-tap logging of each try and reliability over time. */
export function Training() {
  const { dog } = useApp();
  const { t } = useTranslation();
  const data = useQuery(api.training.list, { dogId: dog._id });
  const now = useNow(60_000);
  const back = useBack("/health");
  const [sheet, setSheet] = useState<{ command?: TrainingCommand } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const byCommand = useMemo(() => {
    const m = new Map<Id<"trainingCommands">, TrainingLog[]>();
    for (const l of data?.logs ?? []) m.set(l.commandId, [...(m.get(l.commandId) ?? []), l]);
    return m;
  }, [data]);

  const commands = data?.commands ?? [];
  const active = commands.filter((c) => !c.archived);
  const archived = commands.filter((c) => c.archived);
  const weekStart = startOfWeek(now, { weekStartsOn: 1 }).getTime();
  const triesWeek = (data?.logs ?? []).filter((l) => l.at >= weekStart).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("training.title")}
        back={back}
        action={
          <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setSheet({})}>
            <Plus className="size-4" /> {t("training.new")}
          </button>
        }
      />

      {data && active.length > 0 && <p className="-mt-3 text-sm text-muted">{t("training.triesWeek", { count: triesWeek })}</p>}

      {data && commands.length === 0 && (
        <section className="card space-y-3 p-4">
          <p className="text-sm text-muted">{t("training.intro", { name: dog.name })}</p>
          <QuickAdd existing={[]} />
        </section>
      )}

      {active.length > 0 && (
        <>
          <p className="text-xs text-muted">{t("training.resultHint")}</p>
          <ul className="space-y-3">
            {active.map((c) => (
              <CommandCard key={c._id} command={c} logs={byCommand.get(c._id) ?? []} now={now} onOpen={() => setSheet({ command: c })} />
            ))}
          </ul>
        </>
      )}

      {archived.length > 0 && (
        <section>
          <button type="button" className="btn-ghost px-2 text-sm text-muted" aria-expanded={showArchived} onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />} {t("training.archived", { count: archived.length })}
          </button>
          {showArchived && (
            <ul className="card mt-2 divide-y divide-line px-4">
              {archived.map((c) => {
                const s = commandStats(byCommand.get(c._id) ?? []);
                return (
                  <li key={c._id}>
                    <button type="button" className="flex w-full items-center gap-3 py-3 text-left opacity-70" onClick={() => setSheet({ command: c })}>
                      <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                      <span className="text-sm tabular-nums text-muted">{s.current !== null ? `${s.current}%` : "–"}</span>
                      <ChevronRight className="size-4 text-muted" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <CommandSheet
        open={sheet !== null}
        onClose={() => setSheet(null)}
        command={sheet?.command && commands.find((c) => c._id === sheet.command!._id)}
        logs={sheet?.command ? (byCommand.get(sheet.command._id) ?? []) : []}
        existing={commands.map((c) => c.name)}
      />
    </div>
  );
}

function CommandCard({ command, logs, now, onOpen }: { command: TrainingCommand; logs: TrainingLog[]; now: number; onOpen: () => void }) {
  const { t } = useTranslation();
  const log = useMutation(api.training.log);
  const removeLog = useMutation(api.training.removeLog);
  const toast = useToast();
  const s = commandStats(logs);
  const delta = s.current !== null && s.previous !== null ? s.current - s.previous : 0;

  return (
    <li className="card p-4">
      <button type="button" className="flex w-full items-start gap-3 text-left" onClick={onOpen} aria-label={t("training.editTitle", { name: command.name })}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-bold">{command.name}</span>
          {command.cue && <span className="block truncate text-sm text-muted">{command.cue}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className={`rounded-full px-2 py-0.5 font-semibold ${levelClass[s.level]}`}>{t(`training.level.${s.level}`)}</span>
            {s.lastAt && <span>{t("training.lastTry", { ago: ago(s.lastAt, now) })}</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-2xl font-extrabold tabular-nums">
            {s.current ?? "–"}
            {s.current !== null && <span className="text-base font-bold">%</span>}
          </span>
          <span className="block text-xs text-muted">{s.tries ? t("training.lastTries", { count: s.recent.length }) : t("training.noTries")}</span>
          {delta !== 0 && (
            <span className={`flex items-center justify-end gap-1 text-xs font-semibold ${delta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
              {delta > 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
              {t("training.trendFrom", { pct: s.previous })}
            </span>
          )}
        </span>
      </button>

      {s.recent.length > 0 && (
        <div
          className="mt-3 flex gap-1.5"
          role="img"
          aria-label={t("training.recentDots", { list: s.recent.map((l) => resultLabel(l.result)).join(", ") })}
        >
          {s.recent.map((l) => (
            <span key={l._id} className={`h-2 flex-1 rounded-full ${resultMeta[l.result].dot}`} />
          ))}
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2">
        {RESULTS.map((r) => (
          <button
            key={r}
            type="button"
            className={`flex flex-col items-center rounded-xl py-2 text-xs font-semibold transition active:scale-95 ${resultMeta[r].btn}`}
            aria-label={t("training.logAs", { name: command.name, result: resultLabel(r) })}
            onClick={async () => {
              try {
                const id = await log({ commandId: command._id, result: r });
                toast({
                  text: t("training.logged", { name: command.name, result: resultLabel(r) }),
                  action: { label: t("common.undo"), run: () => void removeLog({ logId: id }) },
                });
              } catch (err) {
                toast({ text: errorMessage(err), error: true });
              }
            }}
          >
            <span className="text-lg" aria-hidden>{resultMeta[r].emoji}</span>
            {resultLabel(r)}
          </button>
        ))}
      </div>
    </li>
  );
}
