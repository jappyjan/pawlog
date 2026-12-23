import { useEffect, useRef } from "react";

/** False once the form was left: what is saved late must not close or change what is open by then. */
export function useStillHere() {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  return here;
}
