import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Status } from "../../lib/analysis/summary";

/** A question as the card's title, its answer first, then whatever backs it up. */
export function QuestionCard({ question, sub, answer, action, children }: { question: string; sub?: string; answer?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="hyphens-auto break-words font-bold">{question}</h2>
          {sub && <p className="text-xs text-muted">{sub}</p>}
        </div>
        {action}
      </div>
      {answer && <div className="mt-2 break-words text-[15px]">{answer}</div>}
      {children}
    </section>
  );
}

const STATUS = {
  ok: { icon: CircleCheck, tone: "text-emerald-600 dark:text-emerald-400" },
  watch: { icon: TriangleAlert, tone: "text-amber-600 dark:text-amber-400" },
  noData: { icon: CircleDashed, tone: "text-muted" },
} as const;

/** One finding with its status as icon and words, never colour alone. */
export function StatusRow({ status, title, detail }: { status: Status; title: string; detail?: ReactNode }) {
  const { t } = useTranslation();
  const { icon: Icon, tone } = STATUS[status];
  return (
    <li className="flex gap-2.5 py-2.5">
      <Icon className={`mt-0.5 size-5 shrink-0 ${tone}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="min-w-0 break-words font-semibold">{title}</span>
          <span className={`text-xs font-semibold ${tone}`}>{t(`status.${status}`)}</span>
        </p>
        {detail && <p className="break-words text-sm text-muted">{detail}</p>}
      </div>
    </li>
  );
}
