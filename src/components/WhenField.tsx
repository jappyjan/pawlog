import { useTranslation } from "react-i18next";
import { customWhen, whenAt, type When } from "../lib/when";

const AGO = [0, 15, 30, 60] as const;

/** Quick chips for new entries, a date and time field for edits. */
export function WhenField({ value, onChange }: { value: When; onChange: (w: When) => void }) {
  const { t } = useTranslation();
  return (
    <fieldset>
      <legend className="label">{t("log.when")}</legend>
      <div className="flex flex-wrap gap-2">
        {AGO.map((m) => {
          const on = value.mode === "ago" && value.minutes === m;
          return (
            <button key={m} type="button" aria-pressed={on} className={`chip py-2 ${on ? "chip-on" : ""}`} onClick={() => onChange({ mode: "ago", minutes: m })}>
              {m === 0 ? t("log.now") : m < 60 ? t("log.minAgo", { m }) : t("log.hAgo", { h: m / 60 })}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={value.mode === "custom"}
          className={`chip py-2 ${value.mode === "custom" ? "chip-on" : ""}`}
          onClick={() => value.mode !== "custom" && onChange(customWhen(whenAt(value)))}
        >
          {t("log.earlier")}
        </button>
      </div>
      {value.mode === "custom" && (
        <input
          type="datetime-local"
          aria-label={t("log.when")}
          className="input mt-2"
          value={value.value}
          onChange={(e) => onChange({ mode: "custom", value: e.target.value })}
          required
        />
      )}
    </fieldset>
  );
}
