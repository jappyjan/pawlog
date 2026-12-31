import { lazy, Suspense, useState } from "react";
import { Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router";
import { EventSheet } from "../components/EventSheet";
import { FoodChanges } from "../components/FoodChanges";
import { GoalsSheet } from "../components/GoalsSheet";
import { More, StatusMark } from "../components/health/cards";
import { StoolStrip, WeekChart, WeightLine } from "../components/health/charts";
import { MarkDaysSheet } from "../components/health/MarkDaysSheet";
import { MedsCard } from "../components/health/MedsCard";
import { DidItHelp, LinkRows, LogNow, Recent } from "../components/health/parts";
import { SignList } from "../components/health/SignList";
import { Untagged } from "../components/health/Untagged";
import { VetCard } from "../components/health/VetCard";
import { PageHeader } from "../components/PageHeader";
import { TrialSteps } from "../components/trial/TrialSteps";
import { addDays } from "../lib/analysis/dates";
import { byOutcome, LINK_DAYS, linksFor } from "../lib/analysis/links";
import { changesFor, type TopicFacts } from "../lib/analysis/topics";
import { useApp } from "../lib/app";
import type { EventType } from "../lib/events";
import { outcomeName, reactionText, scaleOf, suspectName, topicText } from "../lib/topicText";
import { useDogData } from "../lib/useDogData";
import { useTopics, type Topics } from "../lib/useTopics";
import { useTracked, type Tracked } from "../lib/useTracked";

// Their charts need a large library, which only editing should load.
const BehaviourSheet = lazy(() => import("../components/BehaviourSheet").then((m) => ({ default: m.BehaviourSheet })));
const CommandSheet = lazy(() => import("../components/CommandSheet").then((m) => ({ default: m.CommandSheet })));

/** /health/:id, one topic in full. Nothing is nested deeper than this. */
export function HealthTopic() {
  const { id = "" } = useParams();
  const { dog } = useApp();
  const key = `${dog._id}:${id}`;
  return <div key={key} className="space-y-4">{id === "meds" ? <Meds /> : id === "vet" ? <Vet /> : <Loaded id={id} />}</div>;
}

function Meds() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("meds.title")} back="/health" />
      <MedsCard />
    </>
  );
}

function Vet() {
  const { t } = useTranslation();
  const [log, setLog] = useState(false);
  return (
    <>
      <PageHeader title={t("health.vet")} back="/health" />
      <Link to="/vet-summary" className="btn-primary w-full py-3.5">{t("health.openVetSummary")}</Link>
      <VetCard onLog={() => setLog(true)} />
      <EventSheet open={log} onClose={() => setLog(false)} initialType="vet" />
    </>
  );
}

function Loaded({ id }: { id: string }) {
  const { t } = useTranslation();
  const tracked = useTracked();
  const stats = useTopics(useDogData({ days: LINK_DAYS }, { baseline: true }), tracked);
  if (!stats) return <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>;
  if (id === "reaction") return <Reaction stats={stats} />;
  // Unknown, archived, deleted, or another dog's.
  const topic = stats.topics.find((x) => x.id === id);
  return topic ? <Topic topic={topic} stats={stats} tracked={tracked} /> : <Navigate to="/health" replace />;
}

const PERIODS = [
  { weeks: 12, label: "health.weeks12" },
  { weeks: 26, label: "health.months6" },
] as const;

function Topic({ topic, stats, tracked }: { topic: TopicFacts; stats: Topics; tracked: Tracked }) {
  const { t } = useTranslation();
  const { dog } = useApp();
  const { data, links, compared } = stats;
  const [weeks, setWeeks] = useState<number>(PERIODS[0].weeks);
  const [editing, setEditing] = useState(false);
  // Loaded when first needed, then kept, so that closing gives the focus back.
  const [edited, setEdited] = useState(false);
  if (editing && !edited) setEdited(true);
  const [marking, setMarking] = useState(false);
  const [log, setLog] = useState<EventType | null>(null);
  const { name, verdict, basis } = topicText(topic, dog.name);
  const { kind } = topic;
  const goals = kind === "weight" || kind === "food";
  const from = addDays(data.today, -(weeks * 7 - 1));
  const changes = changesFor(kind, data.changes, data.trials, from, data.today);
  const own = linksFor(links, topic.id);
  return (
    <>
      <PageHeader
        title={name}
        back="/health"
        action={
          (goals || kind === "behaviour" || kind === "training") && (
            <button type="button" className="btn-ghost shrink-0 px-3 py-2 text-sm" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> {t(goals ? "goals.edit" : "common.edit")}
            </button>
          )
        }
      />

      <section className="card space-y-1 p-4">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          {/* On a narrow screen the mark goes below instead of squeezing a long sentence. */}
          <p className="min-w-0 grow basis-40 break-words text-lg font-bold leading-snug">{verdict}</p>
          {topic.status !== "ok" && <StatusMark status={topic.status} words />}
        </div>
        {basis && <p className="text-sm text-muted">{basis}</p>}
      </section>

      <LogNow topic={topic} tracked={tracked} onLog={setLog} />

      {topic.kind === "signs" ? (
        topic.signs.length > 0 && <section className="card px-4 py-1.5"><SignList signs={topic.signs} /></section>
      ) : (
        <section className="card space-y-4 p-4">
          <div className="flex gap-2" role="group" aria-label={t("health.period")}>
            {PERIODS.map((p) => (
              <button key={p.weeks} type="button" aria-pressed={weeks === p.weeks} className={`chip ${weeks === p.weeks ? "chip-on" : ""}`} onClick={() => setWeeks(p.weeks)}>{t(p.label)}</button>
            ))}
          </div>
          {topic.kind === "weight" ? <WeightLine key={weeks} data={data} topic={topic} days={weeks * 7} changes={changes} /> : <WeekChart key={weeks} stats={stats} topic={topic} n={weeks} changes={changes} />}
          {kind === "stool" && <StoolStrip data={data} />}
          {kind !== "training" && (
            <>
              <More to="/timeline">{t("health.longer")}</More>
              <DidItHelp stats={stats} topic={topic} changes={changes} />
            </>
          )}
        </section>
      )}

      {(kind === "behaviour" || kind === "stool") && (
        <section className="card space-y-4 p-4">
          <div>
            <h2 className="font-bold">{t("connections.title")}</h2>
            {own.length ? <p className="text-xs text-muted">{scaleOf(own[0], data)}</p> : <p className="mt-1 text-sm text-muted">{t(compared.includes(topic.id) ? "connections.nothing" : "connections.tooFew")}</p>}
          </div>
          <LinkRows links={own} data={data} />
          <More to="/health/reaction">{t("connections.all")}</More>
        </section>
      )}

      {kind === "food" && (
        <>
          <section className="card flex flex-wrap gap-2 p-4">
            <button type="button" className="btn-soft flex-1 py-2 text-sm" onClick={() => setMarking(true)}>{t("feeding.markDays")}</button>
            <Link to="/food" className="btn-ghost flex-1 border border-line py-2 text-sm">{t("health.foodList")}</Link>
          </section>
          <FoodChanges data={data} />
          <div className="card p-1 empty:hidden">
            <Untagged data={data} />
          </div>
          <MarkDaysSheet data={data} open={marking} onClose={() => setMarking(false)} />
        </>
      )}

      <Recent topic={topic} tracked={tracked} />
      {kind === "behaviour" && <More to="/behaviours">{t("health.allBehaviours")}</More>}
      {kind === "training" && <More to="/training">{t("health.allCommands")}</More>}

      <Suspense fallback={null}>
        {edited && kind === "behaviour" && <BehaviourSheet open={editing} onClose={() => setEditing(false)} behaviour={tracked.watched.find((b) => b._id === topic.id)} logs={tracked.ratingsOf(topic.id)} existing={[]} />}
        {edited && kind === "training" && <CommandSheet open={editing} onClose={() => setEditing(false)} command={tracked.trained.find((c) => c._id === topic.id)} logs={tracked.triesOf(topic.id)} existing={[]} />}
      </Suspense>
      {goals && <GoalsSheet open={editing} onClose={() => setEditing(false)} />}
      <EventSheet open={log !== null} onClose={() => setLog(null)} initialType={log ?? undefined} />
    </>
  );
}

/** What the dog may not tolerate: the running trial, and everything that goes with better or worse days. */
function Reaction({ stats: { data, links, suspect, compared } }: { stats: Topics }) {
  const { t } = useTranslation();
  const { dog } = useApp();
  return (
    <>
      <PageHeader title={t("health.q.reaction", { name: dog.name })} back="/health" />
      <section className="card space-y-1 p-4">
        <p className="break-words text-lg font-bold leading-snug">{reactionText({ suspect, compared }, data)}</p>
        <p className="text-sm text-muted">{suspect ? t("connections.certain", { what: suspectName(suspect, data) }) : t("connections.basis")}</p>
      </section>
      {data.trial && (
        <section className="card p-4">
          <h2 className="font-bold">{t("trial.title")}</h2>
          <TrialSteps trial={data.trial} today={data.today} />
          <Link to="/trial" className="btn-soft mt-3 w-full py-2 text-sm">{t("agree.openTrial")}</Link>
        </section>
      )}
      {byOutcome(links).map(({ key, links }) => (
        <section key={key} className="card space-y-4 p-4">
          <div>
            <h2 className="font-bold">{outcomeName(links[0], data)}</h2>
            <p className="text-xs text-muted">{scaleOf(links[0], data)}</p>
          </div>
          <LinkRows links={links} data={data} />
        </section>
      ))}
      {!links.length && compared.length > 0 && <p className="card p-4 text-sm text-muted">{t("connections.none")}</p>}
      <p className="px-1 text-xs text-muted">{t("connections.note")}</p>
      <More to="/patterns">{t("connections.all")}</More>
    </>
  );
}
