import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { askSettingOf } from "../../convex/asking";
import { useApp } from "../lib/app";
import { ago, errorMessage } from "../lib/format";
import { useNow } from "../lib/useNow";
import { askLabel } from "../components/AskSetting";
import { PageHeader } from "../components/PageHeader";
import { useToast } from "../components/Toast";
import { useBack } from "../lib/useBack";
import { BehaviourSheet, DayStrip, QuickAdd, TrendBadge } from "../components/BehaviourSheet";
import {
  SEVERITIES,
  WINDOW_DAYS,
  bandOf,
  behaviourStats,
  fmtAvg,
  severityLabel,
  severityMeta,
  type Behaviour,
  type BehaviourLog,
} from "../lib/behaviours";

/** Behaviours to keep an eye on (paw licking, scratching, …), with one-tap notes and whether they get better or worse. */
export function Behaviours() {
  const { dog } = useApp();
  const { t } = useTranslation();
  const data = useQuery(api.behaviours.list, { dogId: dog._id });
  const now = useNow(60_000);
  const back = useBack("/health");
  const asks = askSettingOf(dog);
  const whoStarts = t(asks.every === 0 ? "ask.offIntro" : "ask.intro");
  const [sheet, setSheet] = useState<{ behaviour?: Behaviour } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const byBehaviour = useMemo(() => {
    const m = new Map<Id<"behaviours">, BehaviourLog[]>();
    for (const l of data?.logs ?? []) m.set(l.behaviourId, [...(m.get(l.behaviourId) ?? []), l]);
    return m;
  }, [data]);

  const behaviours = data?.behaviours ?? [];
  const active = behaviours.filter((b) => !b.archived);
  const archived = behaviours.filter((b) => b.archived);

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("behaviours.title")}
        back={back}
        action={
          <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setSheet({})}>
            <Plus className="size-4" /> {t("behaviours.new")}
          </button>
        }
      />

      {data && behaviours.length === 0 && (
        <section className="card space-y-3 p-4">
          <p className="text-sm text-muted">{t("behaviours.intro")} {whoStarts}</p>
          <QuickAdd existing={[]} />
        </section>
      )}

      {active.length > 0 && (
        <>
          <Link to="/reminders" className="card flex items-center gap-3 p-4 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block hyphens-auto break-words font-semibold">{t("ask.setting")}</span>
              <span className="text-muted">{askLabel(t, asks)}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted" />
          </Link>
          <p className="text-xs text-muted">{whoStarts} {t("behaviours.hint")}</p>
          <ul className="space-y-3">
            {active.map((b) => (
              <BehaviourCard key={b._id} behaviour={b} logs={byBehaviour.get(b._id) ?? []} now={now} onOpen={() => setSheet({ behaviour: b })} />
            ))}
          </ul>
        </>
      )}

      {archived.length > 0 && (
        <section>
          <button type="button" className="btn-ghost px-2 text-sm text-muted" aria-expanded={showArchived} onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />} {t("behaviours.archived", { count: archived.length })}
          </button>
          {showArchived && (
            <ul className="card mt-2 divide-y divide-line px-4">
              {archived.map((b) => (
                <li key={b._id}>
                  <button type="button" className="flex w-full items-center gap-3 py-3 text-left opacity-70" onClick={() => setSheet({ behaviour: b })}>
                    <span className="min-w-0 flex-1 truncate font-semibold">{b.name}</span>
                    <span className="text-sm text-muted">{t("behaviours.entries", { count: byBehaviour.get(b._id)?.length ?? 0 })}</span>
                    <ChevronRight className="size-4 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <BehaviourSheet
        open={sheet !== null}
        onClose={() => setSheet(null)}
        behaviour={sheet?.behaviour && behaviours.find((b) => b._id === sheet.behaviour!._id)}
        logs={sheet?.behaviour ? (byBehaviour.get(sheet.behaviour._id) ?? []) : []}
        existing={behaviours.map((b) => b.name)}
      />
    </div>
  );
}

function BehaviourCard({ behaviour, logs, now, onOpen }: { behaviour: Behaviour; logs: BehaviourLog[]; now: number; onOpen: () => void }) {
  const { t } = useTranslation();
  const log = useMutation(api.behaviours.log);
  const removeLog = useMutation(api.behaviours.removeLog);
  const toast = useToast();
  const s = behaviourStats(logs, now);

  return (
    <li className="card p-4">
      <button type="button" className="flex w-full items-start gap-3 text-left" onClick={onOpen} aria-label={t("behaviours.open", { name: behaviour.name })}>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 hyphens-auto break-words text-lg font-bold">{behaviour.name}</span>
          {behaviour.notes && <span className="block truncate text-sm text-muted">{behaviour.notes}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {s.current !== null && (
              <span className={`rounded-full px-2 py-0.5 font-semibold ${severityMeta[bandOf(s.current)].badge}`}>{severityLabel(bandOf(s.current))}</span>
            )}
            {s.lastAt && <span>{t("behaviours.lastEntry", { ago: ago(s.lastAt, now) })}</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-2xl font-extrabold tabular-nums">
            {s.current !== null ? fmtAvg(s.current) : "–"}
            {s.current !== null && <span className="text-base font-bold text-muted"> / 3</span>}
          </span>
          <span className="block text-xs text-muted">{s.current !== null ? t("behaviours.avgDays", { count: WINDOW_DAYS }) : t("behaviours.noEntries")}</span>
          <TrendBadge trend={s.trend} previous={s.previous} />
        </span>
      </button>

      {s.total > 0 && <DayStrip strip={s.strip} />}

      <div className="mt-3 grid grid-cols-4 gap-2">
        {SEVERITIES.map((sev) => (
          <button
            key={sev}
            type="button"
            className={`flex min-w-0 flex-col items-center rounded-xl px-0.5 py-2 text-[11px] font-semibold min-[360px]:px-1 min-[360px]:text-xs transition active:scale-95 ${severityMeta[sev].btn}`}
            aria-label={t("behaviours.logAs", { name: behaviour.name, severity: severityLabel(sev) })}
            onClick={async () => {
              try {
                const id = await log({ behaviourId: behaviour._id, severity: sev });
                toast({
                  text: t("behaviours.logged", { name: behaviour.name, severity: severityLabel(sev) }),
                  action: { label: t("common.undo"), run: () => void removeLog({ logId: id }) },
                });
              } catch (err) {
                toast({ text: errorMessage(err), error: true });
              }
            }}
          >
            <span className="text-lg" aria-hidden>{severityMeta[sev].emoji}</span>
            <span className="max-w-full hyphens-auto break-words leading-tight">{severityLabel(sev)}</span>
          </button>
        ))}
      </div>
    </li>
  );
}
