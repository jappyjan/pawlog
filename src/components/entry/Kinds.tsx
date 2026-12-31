import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EventIcon, type EventType } from "../../lib/events";
import { severityLabel, severityMeta } from "../../lib/behaviours";
import { startOfLocalDay } from "../../lib/format";
import type { Tracked } from "../../lib/useTracked";
import { kindLabel, type EntryKind } from "../EventSheet";
import { AddIcon, Badge, behaviourIcon, FoodChangeIcon, Heading, TINT, TrainingIcon } from "./icons";

export type Step = { to: "event"; kind: EntryKind } | { to: "behaviour"; id: string } | { to: "commands" } | { to: "command"; id: string } | { to: "newBehaviour" } | { to: "newCommand" } | { to: "foodChange" };

const DAILY: EntryKind[] = ["pee", "poop", "walk", "meal", "treat", "medication"];
const RARE: EventType[] = ["vitals", "weight", "symptom", "vet", "note"];

/** Everything that can be logged. Behaviours are logged far more often than training, so each is a tile of its own and the commands share one small entry. */
export function Kinds({ tracked, onStep }: { tracked: Tracked; onStep: (s: Step) => void }) {
  const { t } = useTranslation();
  const today = startOfLocalDay();
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-3 gap-2">
        {DAILY.map((k) => (
          <Tile key={k} icon={<EventIcon type={k === "treat" ? "meal" : k} treat={k === "treat"} large />} label={kindLabel(k, t)} onClick={() => onStep({ to: "event", kind: k })} />
        ))}
      </div>

      <section className="space-y-2">
        <Heading>{t("behaviours.title")}</Heading>
        <div className="grid grid-cols-3 gap-2">
          {/* Not yet known is not the same as none. */}
          {!tracked.loaded && <p className="col-span-3 py-2 text-sm text-muted" role="status">{t("common.loading")}</p>}
          {tracked.watched.map((b) => {
            const last = tracked.ratingsOf(b._id).at(-1);
            return (
              <Tile
                key={b._id}
                icon={<Badge large icon={behaviourIcon(b.name)} tint={TINT.behaviour} />}
                label={b.name}
                sub={last && last.at >= today ? <><Dot className={severityMeta[last.severity].dot} />{severityLabel(last.severity)}</> : t("entry.openToday")}
                onClick={() => onStep({ to: "behaviour", id: b._id })}
              />
            );
          })}
          {tracked.loaded && <Tile icon={<Badge large icon={AddIcon} tint={TINT.add} />} label={t("entry.behaviour")} sub={t("entry.isNew")} onClick={() => onStep({ to: "newBehaviour" })} />}
        </div>
      </section>

      <section className="space-y-2">
        <Heading>{t("entry.rare")}</Heading>
        <div className="grid grid-cols-3 gap-x-1 gap-y-2">
          <Small icon={<Badge icon={TrainingIcon} tint={TINT.training} />} label={t("training.title")} onClick={() => onStep({ to: "commands" })} />
          {RARE.map((k) => (
            <Small key={k} icon={<EventIcon type={k} />} label={kindLabel(k, t)} onClick={() => onStep({ to: "event", kind: k })} />
          ))}
          <Small icon={<Badge icon={FoodChangeIcon} tint={TINT.food} />} label={t("switches.newFood")} onClick={() => onStep({ to: "foodChange" })} />
        </div>
      </section>
    </div>
  );
}

export const Dot = ({ className }: { className: string }) => <span className={`inline-block size-2 shrink-0 rounded-full ${className}`} aria-hidden />;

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
