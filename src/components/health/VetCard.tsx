import { useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../../convex/_generated/api";
import { useApp } from "../../lib/app";
import { fmt } from "../../lib/format";

export function VetCard({ onLog }: { onLog: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const vetVisits = useQuery(api.events.list, { dogId: dog._id, type: "vet", paginationOpts: { numItems: 10, cursor: null } });
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="min-w-0 hyphens-auto break-words font-bold">{t("health.vetVisits")}</h2>
        <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={onLog}>
          <Plus className="size-4" /> {t("health.logVisit")}
        </button>
      </div>
      {vetVisits?.page.length === 0 && <p className="text-sm text-muted">{t("health.noVet")}</p>}
      <ul className="space-y-3">
        {vetVisits?.page.map((v) => (
          <li key={v._id} className="rounded-xl bg-bg p-3">
            <p className="text-sm font-bold">{fmt(v.at, "d MMM yyyy")}</p>
            {v.notes && <p className="whitespace-pre-wrap break-words text-sm">{v.notes}</p>}
          </li>
        ))}
      </ul>
      {(dog.vetName || dog.vetPhone) && (
        <p className="mt-3 text-sm text-muted">
          {dog.vetName} {dog.vetPhone && <a className="font-semibold text-brand" href={`tel:${dog.vetPhone}`}>{dog.vetPhone}</a>}
        </p>
      )}
    </section>
  );
}
