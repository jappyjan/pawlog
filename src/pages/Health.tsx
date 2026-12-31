import { useState, type ReactNode } from "react";
import { FlaskConical, HeartPulse, Pill, Plus, Stethoscope, Utensils } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { More, NumberCard, ReactionCard, StatusMark, WideCard } from "../components/health/cards";
import { Mini, StoolStrip } from "../components/health/charts";
import { goalOf, rangeText } from "../components/health/goal";
import { SignList } from "../components/health/SignList";
import { EventSheet } from "../components/EventSheet";
import { LINK_DAYS } from "../lib/analysis/links";
import type { Status } from "../lib/analysis/summary";
import { behaviourAnswer, overall, trainingAnswer, vitalsAnswer, watchFirst, type TopicFacts, type TopicKind } from "../lib/analysis/topics";
import { useApp } from "../lib/app";
import { reactionText, topicText, weightQuestion } from "../lib/topicText";
import { useDogData } from "../lib/useDogData";
import { useTopics, type Topics } from "../lib/useTopics";
import { useTracked } from "../lib/useTracked";

/** The questions one has about a dog, each answered in a sentence and backed by cards that open their topic. */
export function Health() {
  const { t } = useTranslation();
  const data = useDogData({ days: LINK_DAYS }, { baseline: true });
  const stats = useTopics(data, useTracked());
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">{t("nav.health")}</h1>
      {/* Nothing is judged before the whole range has arrived. */}
      {stats ? (
        <>
          <Report stats={stats} />
          <Manage />
        </>
      ) : (
        <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>
      )}
    </div>
  );
}

function Report({ stats }: { stats: Topics }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const { data, topics, suspect, trial, compared } = stats;
  const of = <K extends TopicKind>(kind: K) => topics.filter((x): x is Extract<TopicFacts, { kind: K }> => x.kind === kind);
  const [[stool], [weight], [food], [walking], [signs], behaviours, commands] = [of("stool"), of("weight"), of("food"), of("walking"), of("signs"), of("behaviour"), of("training")];
  const rates = [...of("breathing"), ...of("pulse")];
  const say = (topic: TopicFacts) => topicText(topic, dog.name);

  const behaviour = behaviourAnswer(behaviours);
  const training = trainingAnswer(commands);
  const vitals = vitalsAnswer(rates, signs);
  // Only what this dog is checked for gets a card.
  const counted = rates.filter((x) => x.latest);
  const { q, yes } = weightQuestion(weight, dog.goalDirection, dog.name);
  // Food and walks are what moves the weight, so they share its question and only speak up when something is off.
  const off = [food, walking].filter((x) => x.status === "watch");
  const before = say(stool).before;
  const goal = rangeText(goalOf(dog));

  const parts: { id: string; q: string; a: string; status: Status | null; /** Goes above everything else. */ urgent?: boolean; cards: ReactNode }[] = [
    {
      id: "behaviour",
      q: t("health.q.behaviour"),
      a: t(`health.behaviour.${behaviour.answer}`),
      status: behaviour.status,
      cards: behaviours.length ? (
        cardsOf(stats, behaviours)
      ) : (
        <Link to="/behaviours" className="col-span-full flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-semibold text-brand-ink">
          <Plus className="size-4" aria-hidden /> {t("health.watchSomething")}
        </Link>
      ),
    },
    {
      id: "reaction",
      q: t("health.q.reaction", { name: dog.name }),
      a: reactionText(stats, data),
      status: suspect ? null : compared.length ? "ok" : "noData",
      cards: suspect || trial ? <ReactionCard stats={stats} /> : <span className="col-span-full"><More to="/health/reaction">{t("connections.all")}</More></span>,
    },
    {
      id: "stool",
      q: t("health.q.stool"),
      a: say(stool).verdict,
      status: stool.status,
      cards: <WideCard topic={stool} note={before && t("topics.was", { before })}><StoolStrip data={data} small /></WideCard>,
    },
    {
      id: "weight",
      q,
      a: [yes.trim(), say(weight).verdict, ...off.map((x) => say(x).verdict)].filter(Boolean).join(" "),
      status: off.length ? "watch" : weight.status,
      cards: (
        <>
          <WideCard topic={weight}>
            <Mini stats={stats} topic={weight} className="h-16" />
            {goal && <span className="mt-1.5 flex items-center gap-1.5 text-xs text-muted"><span className="size-2.5 shrink-0 rounded-sm bg-emerald-500/30" aria-hidden />{t("topics.goal", { goal })}</span>}
          </WideCard>
          <NumberCard stats={stats} topic={food} />
          <NumberCard stats={stats} topic={walking} />
        </>
      ),
    },
  ];
  parts.push({
    id: "vitals",
    q: t("health.q.vitals", { name: dog.name }),
    a: vitals.answer === "watch" ? vitals.watch.map((x) => say(x).verdict).join(" ") : t(`health.vitals.${vitals.answer}`),
    status: vitals.status,
    urgent: vitals.answer === "watch" && vitals.urgent,
    cards:
      counted.length || signs.signs.length ? (
        <>
          {cardsOf(stats, counted)}
          {signs.signs.length > 0 && <WideCard topic={signs}><SignList signs={signs.signs} small /></WideCard>}
        </>
      ) : (
        <DoCheck />
      ),
  });
  if (commands.length) parts.push({ id: "training", q: t("health.q.training", { name: dog.name }), a: t(`health.training.${training.answer}`), status: training.status, cards: cardsOf(stats, commands) });

  // Practised commands say nothing about how the dog is doing.
  const state = overall(topics.filter((x) => x.kind !== "training"));
  return (
    <>
      {state !== "watch" && <p className="text-sm text-muted">{t(state === "ok" ? "health.good" : "summary.noData", { name: dog.name })}</p>}
      {watchFirst(watchFirst(parts, (p) => p.status === "watch"), (p) => !!p.urgent).map(({ id, q, a, status, cards }) => (
        <section key={id} className="space-y-2.5 pt-1" aria-labelledby={`q-${id}`}>
          <div>
            <div className="flex items-start justify-between gap-2 max-[17rem]:flex-wrap">
              <h2 id={`q-${id}`} className="min-w-0 break-words text-sm font-semibold text-muted">{q}</h2>
              {status && <StatusMark status={status} words={status === "watch"} />}
            </div>
            <p className="text-balance break-words text-lg font-bold leading-snug">{a}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 max-[17rem]:grid-cols-1">{cards}</div>
        </section>
      ))}
    </>
  );
}

function DoCheck() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="col-span-full flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-semibold text-brand-ink" onClick={() => setOpen(true)}>
        <HeartPulse className="size-4" aria-hidden /> {t("health.doCheck")}
      </button>
      <EventSheet open={open} onClose={() => setOpen(false)} initialType="vitals" />
    </>
  );
}

/** Two cards a row; one left over takes the whole row. */
const cardsOf = (stats: Topics, topics: TopicFacts[]) => topics.map((x, i) => <NumberCard key={x.id} stats={stats} topic={x} wide={topics.length % 2 === 1 && i === topics.length - 1} />);

/** Things to look after rather than to read, always in the same place. */
function Manage() {
  const { t } = useTranslation();
  const jobs = [
    { to: "/health/meds", icon: Pill, tint: "bg-violet-500/15 text-violet-700 dark:text-violet-300", name: t("meds.title") },
    { to: "/health/vet", icon: Stethoscope, tint: "bg-rose-500/15 text-rose-700 dark:text-rose-300", name: t("health.vet") },
    { to: "/food", icon: Utensils, tint: "bg-orange-500/15 text-orange-700 dark:text-orange-300", name: t("health.foodList") },
    { to: "/trial", icon: FlaskConical, tint: "bg-teal-500/15 text-teal-700 dark:text-teal-300", name: t("trial.title") },
  ];
  return (
    <nav className="space-y-2 pt-1" aria-label={t("health.manage")}>
      <h2 className="text-sm font-bold text-muted">{t("health.manage")}</h2>
      <div className="grid grid-cols-2 gap-2 max-[17rem]:grid-cols-1">
        {jobs.map(({ to, icon: Icon, tint, name }) => (
          <Link key={to} to={to} className="card flex min-w-0 items-center gap-2 p-2 font-semibold">
            <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${tint}`} aria-hidden><Icon className="size-4.5" /></span>
            <span className="min-w-0 hyphens-auto break-words text-[13px] leading-tight min-[360px]:text-sm">{name}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
