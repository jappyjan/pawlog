import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { INGREDIENTS, MAX_INGREDIENT_LENGTH, normalizeIngredients } from "../../convex/ingredients";
import { ingredientLabel } from "../lib/labels";
import { useTrials } from "../lib/useDogData";
import { en } from "../i18n/en";
import { de } from "../i18n/de";

/** undefined = not tagged (unknown), [] = explicitly none of these. */
export function IngredientPicker({
  value,
  onChange,
  allowNone,
  legend,
  hint,
}: {
  value: string[] | undefined;
  onChange: (v: string[] | undefined) => void;
  /** Offer "none of these" (for foods, not for trials). */
  allowNone?: boolean;
  legend: string;
  hint?: string;
}) {
  const { t } = useTranslation();
  const foods = useQuery(api.foods.all);
  const trials = useTrials();
  const [typed, setTyped] = useState("");
  const [showAll, setShowAll] = useState(false);
  const picked = value ?? [];

  /** Names the household made up itself, on foods or in trials. */
  const custom = useMemo(() => {
    const used = [...(foods ?? []).flatMap((f) => f.ingredients ?? []), ...(trials ?? []).flatMap((x) => [...x.ingredients, ...x.reintros.flatMap((r) => r.ingredients)])];
    return [...new Set(used)].filter((i) => !(INGREDIENTS as readonly string[]).includes(i));
  }, [foods, trials]);
  const options = [...new Set([...INGREDIENTS, ...custom, ...picked])];
  const shown = showAll ? options : [...new Set([...picked, ...options.slice(0, 12), ...custom])];

  const toggle = (id: string) => {
    // What was typed so far was only to find this one.
    if (ingredientLabel(id).toLowerCase().startsWith(typed.trim().toLowerCase())) setTyped("");
    const next = picked.includes(id) ? picked.filter((i) => i !== id) : [...picked, id];
    onChange(next.length ? next : undefined);
  };
  const add = () => {
    const name = typed.trim();
    if (!name) return;
    // Typing a built-in's name in either language picks the built-in.
    const lower = name.toLowerCase();
    const builtin = INGREDIENTS.find((i) => en.ingredient[i].toLowerCase() === lower || de.ingredient[i].toLowerCase() === lower);
    onChange(normalizeIngredients([...picked, builtin ?? name], custom));
    setTyped("");
  };

  return (
    <fieldset className="space-y-2">
      <legend className="label">{legend}</legend>
      {/* Tapping a chip keeps the text field focused, so its blur does not add the typed name first. */}
      <div className="flex flex-wrap gap-2" onMouseDown={(e) => e.preventDefault()}>
        {allowNone && (
          <button type="button" aria-pressed={value?.length === 0} className={`chip ${value?.length === 0 ? "chip-on" : ""}`} onClick={() => onChange(value?.length === 0 ? undefined : [])}>
            {value?.length === 0 && "✓ "}
            {t("food.noneOfThese")}
          </button>
        )}
        {shown.map((id) => {
          const on = picked.includes(id);
          return (
            <button key={id} type="button" aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`} onClick={() => toggle(id)}>
              {on && "✓ "}
              {ingredientLabel(id)}
            </button>
          );
        })}
        {!showAll && (
          <button type="button" className="chip text-brand" onClick={() => setShowAll(true)}>
            {t("food.moreIngredients")}
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <input
          className="input"
          aria-label={t("food.customIngredient")}
          placeholder={t("food.customIngredient")}
          value={typed}
          maxLength={MAX_INGREDIENT_LENGTH}
          onChange={(e) => setTyped(e.target.value)}
          // A name typed but not added must not get lost on saving. Leaving the app is no blur.
          onBlur={() => document.hasFocus() && add()}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <button type="button" className="btn-soft shrink-0" onClick={add} disabled={!typed.trim()}>
          <Plus className="size-4" /> {t("common.add")}
        </button>
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}
