import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { severityLabel, severityMeta } from "../../lib/behaviours";
import { EventIcon, type EventType } from "../../lib/events";
import { startOfLocalDay } from "../../lib/format";
import { resultLabel, resultMeta } from "../../lib/training";
import type { Tracked } from "../../lib/useTracked";
import { kindLabel, type EntryKind } from "../EventSheet";
import { AddIcon, Badge, behaviourIcon, FoodChangeIcon, Heading, TINT, TrainingIcon } from "./icons";

export type Step = { to: "event"; kind: EntryKind } | { to: "behaviour"; id: string } | { to: "command"; id: string } | { to: "newBehaviour" } | { to: "newCommand" } | { to: "foodChange" };

const DAILY: EntryKind[] = ["pee", "poop", "walk", "meal", "treat", "medication"];
const RARE: EventType[] = ["weight", "symptom", "vet", "note"];

/** Everything that can be logged. Every behaviour and command is a tile of its own. */
export function Kinds({ tracked, onStep }: { tracked: Tracked; onStep: (s: Step) => void }) {
  const { t } = useTranslation();
  const start = startOfLocalDay();
  // Not yet known is not the same as none.
  const loading = <p className="col-span-3 py-2 text-sm text-muted" role="status">{t("common.loading")}</p>;
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-3 gap-2">
        {DAILY.map((k) => (
          <Tile key={k} icon={<EventIcon type={k === "treat" ? "meal" : k} treat={k === "treat"} large />} label={kindLabel(k, t)} onClick={() => onStep({ to: "event", kind: k })} />
        ))}
      </div>

      <section className="space-y-2">
        <Heading>{t("entry.behaviour")}</Heading>
        <div className="grid grid-cols-3 gap-2">
          {!tracked.loaded && loading}
          {tracked.watched.map((b) => {
            const last = tracked.ratingsOf(b._id).at(-1);
            const today = last && last.at >= start ? last : null;
            return (
              <Tile
                key={b._id}
                icon={<Badge large icon={behaviourIcon(b.name)} tint={TINT.behaviour} />}
                label={b.name}
                sub={today ? <><Dot className={severityMeta[today.severity].dot} />{severityLabel(today.severity)}</> : t("entry.openToday")}
                onClick={() => onStep({ to: "behaviour", id: b._id })}
              />
            );
          })}
          {tracked.loaded && <Tile icon={<Badge large icon={AddIcon} tint={TINT.add} />} label={t("entry.watchFor")} sub={t("entry.isNew")} onClick={() => onStep({ to: "newBehaviour" })} />}
        </div>
      </section>

      <section className="space-y-2">
        <Heading>{t("training.title")}</Heading>
        <div className="grid grid-cols-3 gap-2">
          {!tracked.loaded && loading}
          {tracked.trained.map((c) => {
            const last = tracked.triesOf(c._id).slice(-5);
            return (
              <Tile
                key={c._id}
                icon={<Badge large icon={TrainingIcon} tint={TINT.training} />}
                label={c.name}
                sub={last.length ? <>{last.map((l) => <Dot key={l._id} className={resultMeta[l.result].dot} />)}<span className="sr-only">{t("training.recentDots", { list: last.map((l) => resultLabel(l.result)).join(", ") })}</span></> : t("entry.neverYet")}
                onClick={() => onStep({ to: "command", id: c._id })}
              />
            );
          })}
          {tracked.loaded && <Tile icon={<Badge large icon={AddIcon} tint={TINT.add} />} label={t("entry.command")} sub={t("entry.isNew")} onClick={() => onStep({ to: "newCommand" })} />}
        </div>
      </section>

      <section className="space-y-2">
        <Heading>{t("entry.rare")}</Heading>
        <div className="grid grid-cols-5 gap-1">
          {RARE.map((k) => (
            <Small key={k} icon={<EventIcon type={k} />} label={kindLabel(k, t)} onClick={() => onStep({ to: "event", kind: k })} />
          ))}
          <Small icon={<Badge icon={FoodChangeIcon} tint={TINT.food} />} label={t("switches.newFood")} onClick={() => onStep({ to: "foodChange" })} />
        </div>
      </section>
    </div>
  );
}

const Dot = ({ className }: { className: string }) => <span className={`inline-block size-2 shrink-0 rounded-full ${className}`} aria-hidden />;

function Tile({ icon, label, sub, onClick }: { icon: ReactNode; label: string; sub?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-line bg-bg px-1 py-2.5 font-semibold transition active:scale-95 active:bg-brand-soft">
      {icon}
      <span className="line-clamp-3 max-w-full hyphens-auto break-words text-center text-[13px] leading-tight min-[360px]:text-sm">{label}</span>
      {sub && <span className="flex max-w-full items-center gap-1 text-xs font-medium leading-tight text-muted">{sub}</span>}
    </button>
  );
}

function Small({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-w-0 flex-col items-center gap-1 rounded-xl py-1 transition active:scale-95">
      {icon}
      <span className="max-w-full hyphens-auto break-words text-center text-xs font-medium leading-tight">{label}</span>
    </button>
  );
}
