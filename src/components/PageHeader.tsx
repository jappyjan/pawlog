import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";

export function PageHeader({ title, back, action }: { title: string; back: string; action?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1">
      <Link to={back} className="btn-ghost -ml-2 size-10 shrink-0 p-0" aria-label={t("common.back")}>
        <ChevronLeft className="size-5" />
      </Link>
      <h1 className="min-w-0 flex-1 hyphens-auto break-words text-lg min-[360px]:text-2xl font-extrabold">{title}</h1>
      {action}
    </div>
  );
}
