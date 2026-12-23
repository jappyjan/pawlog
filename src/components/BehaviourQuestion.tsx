import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useTranslation } from "react-i18next";
import { answerAt, askedDay, questionState } from "../../convex/asking";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useApp } from "../lib/app";
import { severityLabel, type Severity } from "../lib/behaviours";
import { errorMessage } from "../lib/format";
import { useLogger } from "../lib/useLogger";
import { useNow } from "../lib/useNow";
import { SeverityButtons } from "./entry/RateButtons";
import { useToast } from "./Toast";

const OVER = { answered: "ask.alreadyAnswered", skipped: "ask.allSkipped", over: "ask.over" } as const;

/**
 * The app's question about the behaviours, until everything in it is handled. Someone who
 * came for it (`cameFor`, from the notification) is taken to it, or told that it is over.
 * `onMove`: the card came, went or asks something else, so other things are under the finger now.
 */
export function BehaviourQuestion({ cameFor, onShown, onMove }: { cameFor: boolean; onShown: () => void; onMove: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const toast = useToast();
  const now = useNow(15_000);
  const question = useQuery(api.questions.latest, { dogId: dog._id });
  const day = question && askedDay(question, now);
  const rows = (day && question?.behaviours) || [];
  const state = questionState(day || null, rows);
  const open = state === "open";

  const shown = open && question ? question._id : null;
  const before = useRef<typeof shown>(null);
  useLayoutEffect(() => {
    if (shown !== before.current) onMove();
    before.current = shown;
  }, [shown, onMove]);

  const card = useRef<HTMLElement>(null);
  const loaded = question !== undefined;
  useEffect(() => {
    if (!cameFor || !loaded) return;
    if (state === "open") card.current?.scrollIntoView({ block: "center" });
    else toast({ text: t(OVER[state]) });
    onShown();
  }, [cameFor, loaded, state, onShown, toast, t]);

  if (!question || !day || !open) return null;
  return (
    <section ref={card} className="card space-y-4 border-brand/40 p-4" aria-labelledby="ask-title">
      <h2 id="ask-title" className="font-bold">{t(`ask.${day}`)}</h2>
      {/* Handled rows stay where they are, so that nothing moves under the finger. */}
      {rows.map((b) => (
        <Row key={`${question._id}-${b._id}`} questionId={question._id} behaviour={b} at={() => answerAt(question, Date.now())} />
      ))}
    </section>
  );
}

type Asked = { _id: Id<"behaviours">; name: string; severity: Severity | null; unsure: boolean };

function Row({ questionId, behaviour, at }: { questionId: Id<"behaviourQuestions">; behaviour: Asked; at: () => number }) {
  const { t } = useTranslation();
  const toast = useToast();
  const logger = useLogger();
  const setUnsure = useMutation(api.questions.setUnsure);
  const [busy, setBusy] = useState(false);
  /** The tapped level while it is being saved. */
  const [saving, setSaving] = useState<Severity | null>(null);
  const { _id: behaviourId, name, severity, unsure } = behaviour;
  const handled = severity !== null || unsure;
  const locked = busy || saving !== null;

  const rate = async (s: Severity) => {
    setSaving(s);
    await logger.behaviour(behaviour, s, at());
    setSaving(null);
  };
  const say = async (dontKnow: boolean) => {
    setBusy(true);
    try {
      await setUnsure({ questionId, behaviourId, unsure: dontKnow });
      if (dontKnow) toast({ text: t("ask.skipped", { name }), action: { label: t("common.undo"), run: () => void say(false) } });
    } catch (e) {
      toast({ text: errorMessage(e), error: true });
    }
    setBusy(false);
  };
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-9 flex-wrap items-center gap-x-2">
        <h3 className="min-w-0 flex-[1_1_8rem] hyphens-auto break-words font-semibold">{name}</h3>
        {handled ? (
          <span className="ml-auto shrink-0 text-sm text-muted"><span aria-hidden>✓ </span>{severity !== null ? severityLabel(severity) : t("ask.dontKnow")}</span>
        ) : (
          <button type="button" className="btn-ghost -mr-2 ml-auto shrink-0 px-2 py-1.5 text-sm font-medium text-muted" disabled={locked} aria-label={t("ask.dontKnowAbout", { name })} onClick={() => void say(true)}>
            {t("ask.dontKnow")}
          </button>
        )}
      </div>
      <div className={handled && severity === null ? "opacity-45" : ""}>
        <SeverityButtons name={name} value={severity ?? saving} disabled={locked || handled} onPick={(s) => void rate(s)} />
      </div>
    </div>
  );
}
