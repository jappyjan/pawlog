import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Whether what is `shown` changed less than `ms` ago. A tap that early was aimed at what
 * was there before, e.g. the second one of a double tap.
 */
export function useTooSoon(shown: unknown, ms: number) {
  const changed = useRef(0);
  useLayoutEffect(() => {
    changed.current = performance.now();
  }, [shown]);
  return useCallback(() => performance.now() - changed.current < ms, [ms]);
}
