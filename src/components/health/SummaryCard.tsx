import { useTranslation } from "react-i18next";
import { QuestionCard, StatusRow } from "./shared";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { behaviourRow, stoolRow, type Status } from "../../lib/analysis/summary";
import { feedingVerdict, feedingWindow, intakeBetween, treatLimit } from "../../lib/analysis/feeding";
import { weighDays, weightVerdict } from "../../lib/analysis/weight";
import { num, percent } from "../../lib/labels";
import { goalOf } from "./goal";

export function SummaryCard({ data }: { data: DogData }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const { days, today, trial } = data;
  const rows: { key: string; status: Status; title: string; detail?: string }[] = [];

  const weight = weightVerdict(weighDays(days, data.from), goalOf(dog), today);
  const share = weight.perWeekShare;
  rows.push({
    key: "weight",
    status: weight.ok === null ? "noData" : weight.ok ? "ok" : "watch",
    title: t(weight.vet ? "summary.weight_vet" : weight.state === "past" ? (weight.position === "below" ? "summary.weight_pastBelow" : "summary.weight_pastAbove") : `summary.weight_${weight.state}`),
    detail:
      share === null
        ? weight.latest
          ? `${t("weightCard.basis", { count: weight.count })} ${t("weightCard.fewData")}`
          : t("weightCard.none", { name: dog.name })
        : [
            weight.trend === "flat" ? t("summary.level") : t(share < 0 ? "summary.losing" : "summary.gaining", { pct: `${num(Math.abs(share) * 100, 1)}%` }),
            t("summary.weighIns", { count: weight.count }),
          ].join(" · "),
  });

  const window = feedingWindow(days, today);
  const intake = intakeBetween(days, window.from, window.to, today);
  const feeding = feedingVerdict({ direction: dog.goalDirection, trend: weight.trend, position: weight.position, intake, goal: dog.kcalGoalPerDay });
  const feedingStatus: Status =
    feeding.ok !== null ? (feeding.ok ? "ok" : "watch") : feeding.answer === "paper" && feeding.vsGoal ? (feeding.vsGoal === "on" ? "ok" : "watch") : "noData";
  const basis = `${t("summary.daysOnly", { count: intake.days.length })}${intake.mode === "estimate" ? ` (${t("summary.estimate")})` : ""}`;
  rows.push({
    key: "feeding",
    status: feedingStatus,
    title: t(feedingStatus === "ok" ? "summary.feedingOk" : feedingStatus === "watch" ? "summary.feedingWatch" : "summary.feeding"),
    detail:
      intake.avg === null
        ? t("feeding.noData", { name: dog.name })
        : [`${t("summary.feedingDetail", { kcal: num(intake.avg) })}${dog.kcalGoalPerDay ? t("summary.feedingGoal", { kcal: num(dog.kcalGoalPerDay) }) : ""}`, basis, !dog.goalDirection && t("summary.noGoal")].filter(Boolean).join(" · "),
  });

  const limit = treatLimit(dog.treatLimitPct);
  const treats = intake.treatShare;
  rows.push({
    key: "treats",
    status: treats === null ? "noData" : treats > limit + 1e-9 ? "watch" : "ok",
    title: t(treats === null ? "summary.treats" : treats > limit + 1e-9 ? "summary.treatsHigh" : "summary.treatsOk"),
    detail: treats === null ? undefined : `${t("summary.treatsDetail", { share: percent(treats), limit: percent(limit) })} · ${basis}`,
  });

  for (const b of data.behaviours.filter((x) => !x.archived)) {
    const r = behaviourRow(days, b._id, today, trial);
    const compared = r.status !== "noData" && r.change !== null;
    rows.push({
      key: b._id,
      status: r.status,
      title: compared ? t(`summary.${r.change as "better" | "worse" | "same"}`, { what: b.name }) : b.name,
      detail:
        r.status === "noData"
          ? t("summary.daysOnly", { count: r.after.n })
          : compared
            ? `${t(r.againstBaseline ? "summary.beforeTrial" : "summary.values", { before: num(r.before.avg!, 1), now: num(r.after.avg!, 1) })} · ${t("summary.days", { before: r.before.n, now: r.after.n })}`
            : `${t("summary.nowOnly", { now: num(r.after.avg!, 1) })} · ${t("summary.daysOnly", { count: r.after.n })}`,
    });
  }

  const stool = stoolRow(days, today, trial);
  const loose = stool.looseAfter === null ? null : t("summary.loose", { share: percent(stool.looseAfter), count: stool.after.n });
  rows.push({
    key: "stool",
    status: stool.status,
    title: t(stool.status === "ok" ? "summary.stoolOk" : stool.status === "watch" ? "summary.stoolWatch" : "summary.stool"),
    detail: [stool.warnings > 0 && t("summary.warnings", { count: stool.warnings }), loose ?? t("summary.daysOnly", { count: stool.after.n })].filter(Boolean).join(" · "),
  });

  const watch = rows.filter((r) => r.status === "watch").length;
  const answer = watch ? t("summary.watch", { count: watch }) : rows.some((r) => r.status === "ok") ? t(rows.some((r) => r.status === "noData") ? "summary.partlyOk" : "summary.allOk") : t("summary.noData", { name: dog.name });

  return (
    <QuestionCard question={t("summary.q", { name: dog.name })} sub={t("summary.last4")} answer={<p>{answer}</p>}>
      <ul className="mt-1 divide-y divide-line">
        {rows.map(({ key, ...r }) => (
          <StatusRow key={key} {...r} />
        ))}
      </ul>
    </QuestionCard>
  );
}
