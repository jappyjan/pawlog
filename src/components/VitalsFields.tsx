import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { Timer, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { dayOf } from "../lib/analysis/dates";
import { COUNTING, findingsIn, isPuppy, rateLimits, rateOff, tapRate, type Build, type Rate, type Sign } from "../lib/analysis/vitals";
import { useApp } from "../lib/app";
import { num } from "../lib/labels";
import { useHouseholdDay } from "../lib/useDogData";
import { BODY_SCORES, bodyLabel, CHOICES, findingText, GUM_COLORS, parseRate, signValue, type VitalsDraft } from "../lib/vitals";

type Props = { value: VitalsDraft; onChange: (v: VitalsDraft) => void };

/** A health check without any device. Everything optional: tap a choice again to clear it. */
export function VitalsFields({ value, onChange, at }: Props & { /** When it was checked; NaN while no time is set. */ at: number }) {
  const { t } = useTranslation();
  const { dog } = useApp();
  const { timeZone, today } = useHouseholdDay();
  const last = useQuery(api.events.lastTimes, { dogId: dog._id });
  const build: Build = { kg: last?.weightKg ?? null, puppy: isPuppy(dog.birthDate, Number.isFinite(at) ? dayOf(at, timeZone) : today) };
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">{t("vitals.intro")}</p>
      {/* Judged only once the weight is known, or the pulse would be held against the wrong size. */}
      <RateField rate="breathing" build={build} value={value} onChange={onChange} />
      <RateField rate="pulse" build={last && build} value={value} onChange={onChange} />
      {(Object.keys(CHOICES) as (keyof typeof CHOICES)[]).map((sign) => (
        <SignField key={sign} sign={sign} value={value}>
          <div className="flex flex-wrap gap-2">
            {CHOICES[sign].map((c) => {
              const on = value[sign] === c;
              return (
                <button key={c} type="button" aria-pressed={on} className={`chip py-2 ${on ? "chip-on" : ""}`} onClick={() => onChange({ ...value, [sign]: on ? undefined : c })}>
                  {sign === "gums" && <span className="size-3.5 rounded-full ring-1 ring-black/15" style={{ background: GUM_COLORS[c as keyof typeof GUM_COLORS] }} aria-hidden />}
                  {signValue(sign, c)}
                </button>
              );
            })}
          </div>
        </SignField>
      ))}
      <SignField sign="body" value={value}>
        <div className="grid grid-cols-9 gap-1">
          {BODY_SCORES.map((s) => {
            const on = value.body === s;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                aria-label={signValue("body", s)}
                className={`rounded-xl border-2 py-2.5 text-base font-extrabold leading-none tabular-nums transition ${on ? "border-brand bg-brand-soft text-brand-ink" : "border-line"}`}
                onClick={() => onChange({ ...value, body: on ? undefined : s })}
              >
                {s}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 min-h-5 text-sm text-muted" aria-hidden>{value.body === undefined ? t("vitals.body.scale") : bodyLabel(value.body)}</p>
      </SignField>
    </div>
  );
}

function SignField({ sign, value, children }: { sign: Sign; value: VitalsDraft; children: ReactNode }) {
  const { t } = useTranslation();
  const finding = findingsIn({ [sign]: value[sign] })[0];
  return (
    <fieldset aria-describedby={`vit-${sign}-how`}>
      <legend className="text-sm font-semibold">{t(`vitals.${sign}.label`)}</legend>
      <p id={`vit-${sign}-how`} className="mb-1.5 text-sm text-muted">{t(`vitals.${sign}.how`)}</p>
      {children}
      {finding && <Alert urgent={finding.urgent}>{findingText(finding.id)}</Alert>}
    </fieldset>
  );
}

/** Appears with what it is about, so a screen reader is told right away. */
function Alert({ urgent, children }: { urgent?: boolean; children: ReactNode }) {
  return (
    <p role={urgent ? "alert" : "status"} className={`mt-2 flex gap-2 rounded-xl p-3 text-sm font-medium ${urgent ? "bg-red-500/12 text-red-700 dark:text-red-300" : "bg-amber-500/15"}`}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

/** A rate to type in, or to count by tapping along. */
function RateField({ rate, build, value, onChange }: Props & { rate: Rate; build?: Build }) {
  const { t } = useTranslation();
  const { dog } = useApp();
  const [counting, setCounting] = useState(false);
  // Judged after leaving the field, not while a number is still being typed.
  const [settled, setSettled] = useState(true);
  const count = useRef<HTMLButtonElement>(null);
  const text = value[rate];
  const n = settled ? parseRate(rate, text) : null;
  const off = typeof n === "number" && build ? rateOff(rate, n, build) : null;
  const id = `vit-${rate}`;
  const set = (v: string) => onChange({ ...value, [rate]: v });
  const stop = () => {
    setCounting(false);
    // The pad had the focus. The number field would open the keyboard.
    count.current?.focus();
  };
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold">{t(`vitals.${rate}.label`)}</label>
      <p id={`${id}-how`} className="mb-1.5 text-sm text-muted">{t(`vitals.${rate}.how`, { name: dog.name })}</p>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            maxLength={5}
            className="input py-3 pr-16 text-2xl font-extrabold tabular-nums"
            aria-describedby={`${id}-how`}
            aria-invalid={n === undefined}
            value={text}
            onChange={(e) => {
              setSettled(false);
              set(e.target.value);
            }}
            onBlur={() => setSettled(true)}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-sm font-semibold text-muted">{t("vitals.perMin")}</span>
        </div>
        <button ref={count} type="button" className="btn-soft shrink-0" aria-expanded={counting} aria-label={t(`vitals.${rate}.count`)} onClick={() => setCounting(!counting)}>
          <Timer className="size-5" aria-hidden /> {t(counting ? "common.cancel" : "vitals.count")}
        </button>
      </div>
      {counting && (
        <TapPad
          rate={rate}
          onDone={(r) => {
            set(String(r));
            setSettled(true);
            stop();
          }}
        />
      )}
      {n === undefined && <Alert>{t("errors.server.rate")}</Alert>}
      {off && build && <Alert>{t(off === "high" ? `vitals.${rate}.high` : "vitals.pulse.low", { limit: num(rateLimits(rate, build)[off]) })}</Alert>}
    </div>
  );
}

/** Tapped on every breath or beat; the first tap starts the time, and the rate comes by itself. */
function TapPad({ rate, onDone }: { rate: Rate; onDone: (perMin: number) => void }) {
  const { t } = useTranslation();
  const { seconds, minTaps } = COUNTING[rate];
  const taps = useRef<number[]>([]);
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState(seconds);
  const [failed, setFailed] = useState(false);
  const done = useRef(onDone);
  useEffect(() => void (done.current = onDone));

  const running = count > 0;
  useEffect(() => {
    if (!running) return;
    const end = taps.current[0] + seconds * 1000;
    const id = setInterval(() => {
      const ms = end - performance.now();
      if (ms > 0) return setLeft(Math.ceil(ms / 1000));
      clearInterval(id);
      navigator.vibrate?.([60, 60, 60]);
      const result = tapRate(taps.current, minTaps);
      if (result !== null) return done.current(result);
      taps.current = [];
      setCount(0);
      setLeft(seconds);
      setFailed(true);
    }, 200);
    return () => clearInterval(id);
  }, [running, seconds, minTaps]);

  return (
    <div className="mt-2">
      <button
        type="button"
        // Nothing else can be meant by a tap in this place.
        autoFocus
        className="grid min-h-32 w-full select-none place-items-center content-center gap-1 rounded-2xl border-2 border-dashed border-brand bg-brand-soft p-4 text-center text-brand-ink transition active:scale-[.98] active:border-solid"
        onClick={() => {
          taps.current.push(performance.now());
          setCount(taps.current.length);
          setFailed(false);
          navigator.vibrate?.(10);
        }}
      >
        <span className="text-lg font-bold">{t(`vitals.${rate}.tap`)}</span>
        <span className="text-sm" aria-hidden>{running ? t("vitals.tapping", { count, left }) : t("vitals.tapStart", { seconds })}</span>
      </button>
      {/* Not every tap: that would talk over the counting. */}
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <span className="block h-full rounded-full bg-brand transition-[width] duration-200 ease-linear motion-reduce:transition-none" style={{ width: `${((seconds - left) / seconds) * 100}%` }} />
      </span>
      {failed && <Alert>{t("vitals.tooFewTaps")}</Alert>}
    </div>
  );
}
