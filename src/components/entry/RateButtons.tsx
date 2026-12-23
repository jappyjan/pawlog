import { useTranslation } from "react-i18next";
import { SEVERITIES, severityLabel, severityMeta, type Severity } from "../../lib/behaviours";
import { RESULTS, resultLabel, resultMeta, type TrainingResult } from "../../lib/training";

const look = (big?: boolean) => `flex min-w-0 flex-col items-center gap-0.5 rounded-xl px-0.5 font-semibold min-[360px]:px-1 transition active:scale-95 ${big ? "py-4 text-xs min-[360px]:text-sm" : "py-1.5 text-[11px] min-[360px]:text-xs"}`;
const Emoji = ({ big, children }: { big?: boolean; children: string }) => <span className={big ? "text-3xl" : "text-xl leading-6"} aria-hidden>{children}</span>;

/** The four levels of a behaviour; `big` ones can be hit without looking. */
export function SeverityButtons({ name, value, onPick, big, disabled }: { name: string; value?: Severity | null; onPick: (s: Severity) => void; big?: boolean; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={name}>
      {SEVERITIES.map((s) => (
        <button
          key={s}
          type="button"
          disabled={disabled}
          aria-pressed={value === undefined ? undefined : value === s}
          aria-label={t("behaviours.logAs", { name, severity: severityLabel(s) })}
          onClick={() => onPick(s)}
          className={`${look(big)} ${severityMeta[s].btn} ${value === s ? "ring-2 ring-current" : value != null ? "opacity-45" : ""}`}
        >
          <Emoji big={big}>{severityMeta[s].emoji}</Emoji>
          <span className="max-w-full hyphens-auto break-words leading-tight">{severityLabel(s)}</span>
        </button>
      ))}
    </div>
  );
}

/** How a try of a command went. */
export function ResultButtons({ name, onPick, big }: { name: string; onPick: (r: TrainingResult) => void; big?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={name}>
      {RESULTS.map((r) => (
        <button key={r} type="button" aria-label={t("training.logAs", { name, result: resultLabel(r) })} onClick={() => onPick(r)} className={`${look(big)} ${resultMeta[r].btn}`}>
          <Emoji big={big}>{resultMeta[r].emoji}</Emoji>
          {resultLabel(r)}
        </button>
      ))}
    </div>
  );
}
