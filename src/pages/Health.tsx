import { useState } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useApp } from "../lib/app";
import { useDogData } from "../lib/useDogData";
import { EventSheet } from "../components/EventSheet";
import { FoodChanges } from "../components/FoodChanges";
import { SummaryCard } from "../components/health/SummaryCard";
import { WeightCard } from "../components/health/WeightCard";
import { FeedingCard } from "../components/health/FeedingCard";
import { AgreeCard } from "../components/health/AgreeCard";
import { ActivityCard } from "../components/health/ActivityCard";
import { MedsCard } from "../components/health/MedsCard";
import { VetCard } from "../components/health/VetCard";
import type { EventType } from "../lib/events";

export function Health() {
  const { dog } = useApp();
  const { t } = useTranslation();
  const data = useDogData({ days: 182 }, { baseline: true });
  const [sheet, setSheet] = useState<EventType | null>(null);

  const links = [
    { to: "/timeline", icon: "📈", title: t("links.timeline"), sub: t("links.timelineSub") },
    { to: "/compare", icon: "↔️", title: t("links.compare"), sub: t("links.compareSub") },
    { to: "/patterns", icon: "🔎", title: t("links.patterns"), sub: t("links.patternsSub") },
    { to: "/history?view=calendar", icon: "🗓️", title: t("links.calendar"), sub: t("links.calendarSub") },
    { to: "/vet-summary", icon: "🩺", title: t("links.vet"), sub: t("links.vetSub") },
    { to: "/food", icon: "🍽️", title: t("links.food"), sub: undefined },
    { to: "/training", icon: "🎓", title: t("training.title"), sub: t("training.linkSub", { name: dog.name }) },
    { to: "/behaviours", icon: "🐾", title: t("behaviours.title"), sub: t("behaviours.linkSub", { name: dog.name }) },
  ];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">{t("nav.health")}</h1>

      {/* Nothing is judged before the whole range has arrived. */}
      {data ? (
        <>
          <SummaryCard data={data} />
          <WeightCard data={data} onWeighIn={() => setSheet("weight")} />
          <FeedingCard data={data} onAddMeal={() => setSheet("meal")} />
          <AgreeCard data={data} />
          <FoodChanges data={data} />
          <ActivityCard data={data} />
        </>
      ) : (
        <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>
      )}

      <nav className="card divide-y divide-line">
        {links.map((l) => (
          <Link key={l.to} to={l.to} className="flex items-center gap-3 p-4">
            <span className="text-2xl" aria-hidden>{l.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block break-words font-bold">{l.title}</span>
              {l.sub && <span className="block break-words text-sm text-muted">{l.sub}</span>}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
          </Link>
        ))}
      </nav>

      <MedsCard />
      <VetCard onLog={() => setSheet("vet")} />

      <EventSheet open={sheet !== null} onClose={() => setSheet(null)} initialType={sheet ?? undefined} />
    </div>
  );
}
