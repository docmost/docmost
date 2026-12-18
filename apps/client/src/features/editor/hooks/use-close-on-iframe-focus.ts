import { useEffect, useEffectEvent } from "react";

// Pointer events inside an iframe never reach the page's outside-click handler.
export function useCloseOnIframeFocus(opened: boolean, onClose: () => void) {
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!opened) return;

    let frame = 0;
    const onBlur = () => {
      // Some browsers update activeElement after the window blur event.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (document.activeElement instanceof HTMLIFrameElement) close();
      });
    };

    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      cancelAnimationFrame(frame);
    };
  }, [opened]);
}
