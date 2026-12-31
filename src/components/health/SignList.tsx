import { Check, TriangleAlert } from "lucide-react";
import { isUrgent, type SignNow } from "../../lib/analysis/vitals";
import { dayLong } from "../../lib/labels";
import { adviceText, signName, signValue } from "../../lib/vitals";

const tone = (s: SignNow) => (isUrgent(s) ? "text-red-600 dark:text-red-400" : s.finding ? "text-amber-700 dark:text-amber-300" : "text-emerald-600 dark:text-emerald-400");

function Mark({ sign }: { sign: SignNow }) {
  const Icon = sign.finding ? TriangleAlert : Check;
  return <Icon className={`size-4 shrink-0 ${tone(sign)}`} aria-hidden />;
}

/** The latest of every sign. `small` fits a card that is one link; else each comes with its date and what to do. */
export function SignList({ signs, small }: { signs: SignNow[]; small?: boolean }) {
  if (small)
    return (
      <span className="block space-y-1 text-sm">
        {signs.map((s) => (
          <span key={s.sign} className="flex items-start gap-1.5 leading-tight">
            <Mark sign={s} />
            <span className="min-w-0 hyphens-auto break-words"><span className="text-muted">{signName(s.sign)}:</span> <span className="font-semibold">{signValue(s.sign, s.value)}</span></span>
          </span>
        ))}
      </span>
    );
  return (
    <ul className="divide-y divide-line">
      {signs.map((s) => (
        <li key={s.sign} className="flex gap-2.5 py-2.5 text-sm">
          <span className="pt-0.5"><Mark sign={s} /></span>
          <div className="min-w-0 flex-1 break-words">
            <p className="flex flex-wrap justify-between gap-x-3">
              <span className="min-w-0 font-semibold">{signName(s.sign)}: {signValue(s.sign, s.value)}</span>
              <span className="text-muted">{dayLong(s.day)}</span>
            </p>
            {s.finding && <p className="text-muted">{adviceText(s)}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
