import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";
import i18n from "../i18n";
import { useTooSoon } from "../lib/useTooSoon";

const DOUBLE_TAP_MS = 300;

/** Native modal <dialog>: bottom sheet on phones, card on desktop. */
export function Sheet({
  open,
  onClose,
  title,
  onBack,
  step,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Shows a back arrow before the title (multi-step sheets). */
  onBack?: () => void;
  /** What a multi-step sheet shows. A tap right after it changed is ignored. */
  step?: unknown;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const opened = useTooSoon(open, DOUBLE_TAP_MS);
  const stepped = useTooSoon(step, DOUBLE_TAP_MS);
  const tooSoon = useCallback(() => opened() || stepped(), [opened, stepped]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // The tapped button is gone after a step, and the focus with it. A field that takes it by itself keeps it.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    const at = document.activeElement;
    if (at !== document.body && at !== ref.current) return;
    // Only now, or a sheet that opens would focus it instead of its first control.
    heading.current?.setAttribute("tabindex", "-1");
    heading.current?.focus();
  }, [step]);

  // Light-dismiss fallback where `closedby` isn't supported (Safari).
  useEffect(() => {
    const d = ref.current;
    if (!d || "closedBy" in HTMLDialogElement.prototype) return;
    const outside = (e: PointerEvent) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const down = (e: PointerEvent) => (pressedOutside = outside(e));
    const up = (e: PointerEvent) => {
      if (pressedOutside && outside(e) && !tooSoon()) d.close();
    };
    d.addEventListener("pointerdown", down);
    d.addEventListener("pointerup", up);
    return () => {
      d.removeEventListener("pointerdown", down);
      d.removeEventListener("pointerup", up);
    };
  }, [tooSoon]);

  // Portal to <body>: a sheet opened from inside another sheet's <form> must not end up
  // with a nested <form> in the DOM (the browser would do a native submit and reload).
  return createPortal(
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      // Events from a nested sheet would otherwise count for this one, through React's tree.
      onCancel={(e) => e.target === e.currentTarget && tooSoon() && e.preventDefault()}
      onClickCapture={(e) => {
        if (!tooSoon()) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onClose={(e) => e.target === e.currentTarget && onClose()}
      {...({ closedby: "any" } as object)}
    >
      {open && (
        <div className="pb-safe">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-card px-5 pb-0.5 pt-4">
            <div className="flex min-w-0 items-center gap-1">
              {onBack && (
                <button type="button" className="btn-ghost -ml-2 size-10 shrink-0 p-0" aria-label={i18n.t("common.back")} onClick={onBack}>
                  <ChevronLeft className="size-5" />
                </button>
              )}
              <h2 ref={heading} id={titleId} className="truncate outline-none text-lg font-bold">
                {title}
              </h2>
            </div>
            <button type="button" className="btn-ghost -mr-2 size-10 shrink-0 p-0" aria-label={i18n.t("common.close")} onClick={() => ref.current?.close()}>
              <X className="size-5" />
            </button>
          </div>
          {/* Room at the top, or the header would cover the outline of a focused or chosen first row. */}
          <div className="px-5 pb-6 pt-1.5">{children}</div>
        </div>
      )}
    </dialog>,
    document.body,
  );
}
