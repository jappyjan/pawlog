import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { CircleCheck, Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../../convex/_generated/api";
import { MedicationSheet, type Med } from "../MedicationSheet";
import { useToast } from "../Toast";
import { useApp } from "../../lib/app";
import { useNow } from "../../lib/useNow";
import { ago, dayLabel, fmt, time } from "../../lib/format";

export function MedsCard() {
  const { dog } = useApp();
  const { t } = useTranslation();
  const meds = useQuery(api.medications.list, { dogId: dog._id });
  const [medOpen, setMedOpen] = useState(false);
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="min-w-0 hyphens-auto break-words font-bold">{t("meds.title")}</h2>
        <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setMedOpen(true)}>
          <Plus className="size-4" /> {t("common.add")}
        </button>
      </div>
      {meds?.length === 0 && <p className="text-sm text-muted">{t("meds.empty")}</p>}
      <ul className="divide-y divide-line">
        {/* Ongoing courses first; finished ones sink to the bottom. */}
        {meds
          ?.map((m) => ({ m, ended: courseEnded(m) }))
          .sort((a, b) => Number(a.ended) - Number(b.ended))
          .map(({ m, ended }) => <MedRow key={m._id} m={m} ended={ended} />)}
      </ul>
      <MedicationSheet open={medOpen} onClose={() => setMedOpen(false)} />
    </section>
  );
}

/** Courses finished early carry the exact moment; older ones only their last day. */
const courseEnded = (m: Med) => (m.endsAt !== undefined ? m.endsAt <= Date.now() : !!m.endsOn && m.endsOn < fmt(Date.now(), "yyyy-MM-dd"));

function MedRow({ m, ended }: { m: Med; ended: boolean }) {
  const give = useMutation(api.medications.giveDose);
  const setActive = useMutation(api.medications.setActive);
  const finish = useMutation(api.medications.finish);
  const remove = useMutation(api.medications.remove);
  const toast = useToast();
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  useNow(60_000); // re-check whether the course has ended
  const next = m.reminders.filter((r) => !r.done).sort((a, b) => a.dueAt - b.dueAt)[0];
  return (
    <li className={`py-3 ${m.active && !ended ? "" : "opacity-60"}`}>
      <div className="flex items-center gap-3">
        <span className="text-xl" aria-hidden>💊</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{m.name} {m.dosage && <span className="font-normal text-muted">· {m.dosage}</span>}</span>
          <span className="block text-sm text-muted">
            {t("meds.lastGiven", { ago: ago(m.lastDoseAt) })}
            {m.active && !ended && next && <> · {t("meds.next", { when: `${dayLabel(next.dueAt)} ${time(next.dueAt)}` })}</>}
            {!m.active && !ended && ` · ${t("meds.paused")}`}
            {m.endsOn && ` · ${ended ? t("meds.ended") : t("meds.ends", { date: fmt(new Date(`${m.endsOn}T00:00`), "d MMM yyyy") })}`}
          </span>
          {m.notes && <span className="block text-sm text-muted">{m.notes}</span>}
        </span>
        {m.active && !ended && (
          <button type="button" className="btn-primary py-2" onClick={() => void give({ medicationId: m._id }).then(() => toast({ text: t("meds.given", { name: m.name }) }))}>
            {t("meds.give")}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2 pl-9">
        {!ended && (
          <>
            <button type="button" className="chip text-xs" onClick={() => void setActive({ medicationId: m._id, active: !m.active })}>
              {m.active ? <><Pause className="size-3.5" /> {t("meds.pause")}</> : <><Play className="size-3.5" /> {t("meds.resume")}</>}
            </button>
            <button
              type="button"
              className="chip text-xs"
              onClick={() => {
                if (!confirm(t("meds.finishConfirm", { name: m.name }))) return;
                const now = Date.now();
                void finish({ medicationId: m._id, end: { endsOn: fmt(now, "yyyy-MM-dd"), endsAt: now } }).then(() => toast({ text: t("meds.finished", { name: m.name }) }));
              }}
            >
              <CircleCheck className="size-3.5" /> {t("meds.finish")}
            </button>
          </>
        )}
        <button type="button" className="chip text-xs" onClick={() => setEditing(true)}>
          <Pencil className="size-3.5" /> {t("common.edit")}
        </button>
        <button
          type="button"
          className="chip text-xs text-red-600"
          onClick={() => {
            if (confirm(t("meds.deleteConfirm", { name: m.name }))) void remove({ medicationId: m._id });
          }}
        >
          <Trash2 className="size-3.5" /> {t("common.delete")}
        </button>
      </div>
      <MedicationSheet open={editing} onClose={() => setEditing(false)} med={m} />
    </li>
  );
}
