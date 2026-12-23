import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ChevronRight } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { ASK_CHOICES, ASK_TIMES, askSettingOf, type AskEvery, type AskSetting } from "../../convex/asking";
import { useApp } from "../lib/app";
import { useSave } from "../lib/useSave";
import { Sheet } from "./Sheet";

/** "every 2nd day, 19:30" */
export const askLabel = (t: TFunction, { every, time }: AskSetting) => (every === 0 ? t("ask.every.0") : t("ask.when", { every: t(`ask.every.${every}`), time }));

/** When the app asks about this dog's behaviours. Nothing to show while none is watched. */
export function AskCard() {
  const { dog } = useApp();
  const { t } = useTranslation();
  const [since] = useState(() => Date.now());
  const watched = useQuery(api.behaviours.list, { dogId: dog._id, since })?.behaviours.some((b) => !b.archived);
  const [open, setOpen] = useState(false);
  if (!watched) return null;
  return (
    <section className="card">
      <button type="button" className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setOpen(true)}>
        <span className="min-w-0 flex-1">
          <span className="block hyphens-auto break-words font-bold">{t("ask.setting")}</span>
          <span className="block text-sm text-muted">{askLabel(t, askSettingOf(dog))}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("ask.setting")}>
        <AskForm onDone={() => setOpen(false)} />
      </Sheet>
    </section>
  );
}

function AskForm({ onDone }: { onDone: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const setSchedule = useMutation(api.questions.setSchedule);
  const { save, busy } = useSave(onDone);
  const [every, setEvery] = useState<AskEvery>(askSettingOf(dog).every);
  const [time, setTime] = useState(askSettingOf(dog).time);
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save(() => setSchedule({ dogId: dog._id, every, time }));
      }}
    >
      <fieldset>
        <legend className="label">{t("ask.howOften")}</legend>
        <div className="flex flex-wrap gap-2">
          {ASK_CHOICES.map((c) => (
            <button key={c} type="button" className={`chip py-2 ${every === c ? "chip-on" : ""}`} aria-pressed={every === c} onClick={() => setEvery(c)}>
              {t(`ask.every.${c}`)}
            </button>
          ))}
        </div>
      </fieldset>
      {every !== 0 && (
        <div>
          <label className="label" htmlFor="ask-time">{t("routines.time")}</label>
          <select id="ask-time" className="input" value={time} onChange={(e) => setTime(e.target.value)}>
            {ASK_TIMES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      )}
      <p className="text-xs text-muted">{t(every === 0 ? "ask.offHint" : "ask.hint", { name: dog.name })}</p>
      <button className="btn-primary w-full" disabled={busy}>{t("common.save")}</button>
    </form>
  );
}
