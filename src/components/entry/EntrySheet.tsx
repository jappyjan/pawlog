import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Doc } from "../../../convex/_generated/dataModel";
import type { EventType } from "../../lib/events";
import type { Tracked } from "../../lib/useTracked";
import { EventForm, EventSheet, kindLabel, useFormStart } from "../EventSheet";
import { FoodChangeForm } from "../FoodChangeSheet";
import { Sheet } from "../Sheet";
import { Kinds, type Step } from "./Kinds";
import { BehaviourList, BehaviourStep, NewStep, TrainingStep } from "./steps";

/**
 * The one place to add anything: first what, then its form. Editing an `event` and opening
 * one kind directly (`initialType`) skip the choice.
 */
export function EntrySheet({ tracked, open, onClose, initialType, event, past }: { tracked: Tracked; open: boolean; onClose: () => void; initialType?: EventType; event?: Doc<"events">; /** Forms start with a date and time. */ past?: boolean }) {
  const direct = !!event || !!initialType;
  return (
    <>
      <EventSheet open={open && direct} onClose={onClose} initialType={initialType} event={event} past={past} />
      <AnySheet tracked={tracked} open={open && !direct} onClose={onClose} past={past} />
    </>
  );
}

function AnySheet({ tracked, open, onClose, past }: { tracked: Tracked; open: boolean; onClose: () => void; past?: boolean }) {
  const { t } = useTranslation();
  useFormStart(open);
  const [picked, setStep] = useState<Step | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setStep(null);
  }
  // Someone else may archive or delete what is being logged.
  const gone = tracked.loaded && ((picked?.to === "behaviour" && !tracked.watched.some((b) => b._id === picked.id)) || (picked?.to === "command" && !tracked.trained.some((c) => c._id === picked.id)));
  // Nothing to choose from: straight to a new one.
  if (tracked.loaded && picked?.to === "behaviours" && !tracked.watched.length) setStep({ to: "newBehaviour" });
  const step = gone ? null : picked;
  const inBehaviours = step?.to === "behaviour" || step?.to === "newBehaviour";
  const back = () => setStep(inBehaviours && tracked.watched.length ? { to: "behaviours" } : null);

  const title = () => {
    switch (step?.to) {
      case undefined:
        return t("log.title");
      case "event":
        return kindLabel(step.kind, t);
      case "behaviours":
        return t("entry.behaviour");
      case "behaviour":
        return tracked.behaviours.find((b) => b._id === step.id)?.name ?? "";
      case "command":
        return tracked.commands.find((c) => c._id === step.id)?.name ?? "";
      case "newBehaviour":
        return t("behaviours.new");
      case "newCommand":
        return t("training.new");
      case "foodChange":
        return t("entry.foodSwitch");
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={title()} onBack={step ? back : undefined} step={step}>
      {step ? <StepForm step={step} tracked={tracked} past={past} onStep={setStep} onDone={onClose} /> : <Kinds tracked={tracked} onStep={setStep} />}
    </Sheet>
  );
}

function StepForm({ step, tracked, past, onStep, onDone }: { step: Step; tracked: Tracked; past?: boolean; onStep: (s: Step) => void; onDone: () => void }) {
  switch (step.to) {
    case "event":
      return <EventForm kind={step.kind} past={past} onDone={onDone} />;
    case "behaviours":
      return <BehaviourList tracked={tracked} onStep={onStep} />;
    case "behaviour": {
      const b = tracked.watched.find((x) => x._id === step.id);
      return b ? <BehaviourStep behaviour={b} last={tracked.ratingsOf(b._id).at(-1)} past={past} onDone={onDone} /> : null;
    }
    case "command": {
      const c = tracked.trained.find((x) => x._id === step.id);
      return c ? <TrainingStep command={c} tries={tracked.triesOf(c._id)} past={past} onDone={onDone} /> : null;
    }
    case "newBehaviour":
      return <NewStep what="behaviour" existing={tracked.behaviours} onCreated={(id) => onStep({ to: "behaviour", id })} onLeave={onDone} />;
    case "newCommand":
      return <NewStep what="command" existing={tracked.commands} onCreated={(id) => onStep({ to: "command", id })} onLeave={onDone} />;
    case "foodChange":
      return <FoodChangeForm onDone={onDone} />;
  }
}
