/** The cards of the health page. Each one is a single link to its topic. */
import type { ReactNode } from "react";
import { ChevronRight, CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import type { Status } from "../../lib/analysis/summary";
import type { TopicFacts } from "../../lib/analysis/topics";
import { useApp } from "../../lib/app";
import { ingredientList } from "../../lib/labels";
import { scaleOf, statusText, topicText } from "../../lib/topicText";
import type { Topics } from "../../lib/useTopics";
import { Mini, Versus } from "./charts";
import { TopicIcon } from "./look";

const STATUS = {
  ok: { icon: CircleCheck, tone: "text-emerald-600 dark:text-emerald-400" },
  watch: { icon: TriangleAlert, tone: "text-amber-700 dark:text-amber-300" },
  noData: { icon: CircleDashed, tone: "text-muted" },
};
export function StatusMark({ status, words }: { status: Status; words?: boolean }) {
  const { icon: Icon, tone } = STATUS[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${tone}`}>
      <Icon className="size-4.5" aria-hidden />
      <span className={words ? "" : "sr-only"}>{statusText(status)}</span>
    </span>
  );
}

/** A small text link. The page it opens can come back here. */
export function More({ to, children }: { to: string; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <Link to={to} state={{ from: pathname }} className="inline-flex items-center gap-1 py-1 text-sm font-semibold text-brand-ink">
      {children} <ChevronRight className="size-4" aria-hidden />
    </Link>
  );
}

const cardClass = (status: Status) => `card transition active:scale-[.98] ${status === "watch" ? "border-amber-500 bg-amber-500/8" : ""}`;

const Figure = ({ value, unit }: { value: string; unit: string }) => (
  <span className="flex flex-wrap items-baseline gap-x-1.5 self-start leading-none">
    <span className="text-3xl font-extrabold tabular-nums tracking-tight">{value}</span>
    <span className="text-xs text-muted">{unit}</span>
  </span>
);

/** Its four rows line up with the card beside it, also when a unit or a note needs two lines. */
export function NumberCard({ stats, topic, wide }: { stats: Topics; topic: TopicFacts; wide?: boolean }) {
  const { dog } = useApp();
  const { name, value, unit, words } = topicText(topic, dog.name);
  return (
    <Link to={`/health/${topic.id}`} className={`${cardClass(topic.status)} row-span-4 grid min-w-0 grid-cols-1 grid-rows-subgrid p-3 ${wide ? "col-span-full" : ""}`}>
      <span className="flex items-center gap-2">
        <TopicIcon topic={topic} />
        <span className="line-clamp-2 min-w-0 flex-1 hyphens-auto break-words text-sm font-bold leading-tight">{name}</span>
        {topic.status !== "ok" && <StatusMark status={topic.status} />}
      </span>
      <Figure value={value} unit={unit} />
      <Mini stats={stats} topic={topic} />
      <span className="hyphens-auto break-words text-xs font-medium leading-tight text-muted">{words}</span>
    </Link>
  );
}

/** A topic whose picture needs the room: the number on the left, the picture on the right. `note` replaces what the answer above already says. */
export function WideCard({ topic, note, children }: { topic: TopicFacts; note?: string; children: ReactNode }) {
  const { dog } = useApp();
  const { name, value, unit, words } = topicText(topic, dog.name);
  return (
    <Link to={`/health/${topic.id}`} className={`${cardClass(topic.status)} col-span-full grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] max-[17rem]:grid-cols-1 items-center gap-3 p-3`}>
      <span className="flex min-w-0 flex-col gap-2">
        <span className="flex items-center gap-2">
          <TopicIcon topic={topic} />
          <span className="line-clamp-2 min-w-0 hyphens-auto break-words text-sm font-bold leading-tight">{name}</span>
        </span>
        <Figure value={value} unit={unit} />
        <span className="hyphens-auto break-words text-xs font-medium leading-tight text-muted">{note || words}</span>
      </span>
      <span className="block min-w-0">{children}</span>
    </Link>
  );
}

/** Days with and without the suspected food, and how far the trial is. */
export function ReactionCard({ stats: { suspect, trial, data } }: { stats: Topics }) {
  const { t } = useTranslation();
  return (
    <Link to="/health/reaction" className="card col-span-full block space-y-3 p-4 transition active:scale-[.98]">
      {suspect && (
        <>
          <span className="block text-sm text-muted">{scaleOf(suspect, data)}</span>
          <Versus link={suspect} />
        </>
      )}
      {trial && (
        <span className="block">
          <span className="block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden><span className="block h-full rounded-full bg-teal-600 dark:bg-teal-400" style={{ width: `${trial.share * 100}%` }} /></span>
          <span className="mt-1.5 block text-sm">
            <b>{t("trial.title")}</b>{" "}
            <span className="text-muted">
              {trial.step.step === "reintro"
                ? t("connections.reintro", { what: ingredientList(trial.step.reintro.ingredients) })
                : t("connections.trialWeek", { week: Math.min(trial.step.week, trial.step.weeks), weeks: trial.step.weeks, slips: trial.slips ? t("connections.slips", { count: trial.slips }) : t("connections.noSlips") })}
            </span>
          </span>
        </span>
      )}
    </Link>
  );
}
