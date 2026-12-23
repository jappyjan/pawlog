import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { useApp } from "../../lib/app";
import { severityLabel, severityMeta, type BehaviourLog } from "../../lib/behaviours";
import { sessions } from "../../lib/dayLog";
import { time } from "../../lib/format";
import { resultLabel, resultMeta, type TrainingLog } from "../../lib/training";
import type { Tracked } from "../../lib/useTracked";
import { UserBadge } from "../Avatar";
import { Badge, behaviourIcon, TINT, TrainingIcon } from "../entry/icons";
import { EventRow } from "../EventRow";

/** What a tapped row opens: an event, a rating, or the tries of one session. */
export type LogEntry = { event: Doc<"events"> } | { rating: BehaviourLog } | { tries: TrainingLog[] };

/** One day of the log, newest first: events with behaviour ratings and training among them. */
export function LogRows({ events, behaviour, training, tracked, medName, onOpen }: { events: Doc<"events">[]; behaviour: BehaviourLog[]; training: TrainingLog[]; tracked: Tracked; medName: (id: string) => string | undefined; onOpen: (x: LogEntry) => void }) {
  const { t } = useTranslation();
  const rows: { at: number; node: ReactNode }[] = events.map((e) => ({ at: e.at, node: <EventRow key={e._id} e={e} medName={medName} onClick={() => onOpen({ event: e })} /> }));
  for (const l of behaviour) {
    const name = tracked.behaviours.find((b) => b._id === l.behaviourId)?.name ?? "";
    rows.push({
      at: l.at,
      node: <Row key={l._id} at={l.at} by={[l.byUserId]} icon={<Badge icon={behaviourIcon(name)} tint={TINT.behaviour} />} title={name} detail={`${severityMeta[l.severity].emoji} ${severityLabel(l.severity)}`} note={l.notes} onClick={() => onOpen({ rating: l })} />,
    });
  }
  for (const { at, tries } of sessions(training)) {
    const [{ _id, commandId, result }] = tries;
    const detail = tries.length === 1 ? `${resultMeta[result].emoji} ${resultLabel(result)}` : t("entry.firstCues", { first: tries.filter((x) => x.result === 2).length, n: tries.length });
    rows.push({ at, node: <Row key={_id} at={at} by={[...new Set(tries.map((x) => x.byUserId))]} icon={<Badge icon={TrainingIcon} tint={TINT.training} />} title={tracked.commands.find((c) => c._id === commandId)?.name ?? ""} detail={detail} onClick={() => onOpen({ tries })} /> });
  }
  return <ul>{rows.sort((a, b) => b.at - a.at).map((r) => r.node)}</ul>;
}

/** Looks like an `EventRow`. */
function Row({ at, by, icon, title, detail, note, onClick }: { at: number; by: Id<"users">[]; icon: ReactNode; title: string; detail: string; note?: string; onClick: () => void }) {
  const { memberName, realName } = useApp();
  const { t } = useTranslation();
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-line/40">
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block hyphens-auto break-words font-semibold">{title}<span className="font-normal text-muted"> · {detail}</span></span>
          {note && <span className="block truncate text-sm text-muted">{note}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-sm font-semibold tabular-nums">{time(at)}</span>
          <span className="flex gap-0.5">{by.map((id) => <UserBadge key={id} name={realName(id)} id={id} />)}</span>
          <span className="sr-only">{t("events.loggedBy", { who: by.map(memberName).join(", ") })}</span>
        </span>
      </button>
    </li>
  );
}
