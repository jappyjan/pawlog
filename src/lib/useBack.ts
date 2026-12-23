import { useLocation } from "react-router";

/** Where a page's back arrow leads: the page that linked here with `state={{ from }}`, else `fallback`. */
export function useBack(fallback: string): string {
  const from = (useLocation().state as { from?: unknown } | null)?.from;
  return typeof from === "string" && /^\/(?!\/)/.test(from) ? from : fallback;
}
