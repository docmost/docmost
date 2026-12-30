import { useEffect } from "react";

const COLOR_SCHEME_ATTRIBUTE = "data-mantine-color-scheme";

// Dark pages print in light: the browser drops dark backgrounds and keeps their light text.
export function usePrintColorScheme() {
  useEffect(() => {
    const root = document.documentElement;
    let isPrintingDark = false;

    const printInLight = () => {
      if (root.getAttribute(COLOR_SCHEME_ATTRIBUTE) !== "dark") return;
      root.setAttribute(COLOR_SCHEME_ATTRIBUTE, "light");
      isPrintingDark = true;
    };

    const restoreDark = () => {
      if (!isPrintingDark) return;
      root.setAttribute(COLOR_SCHEME_ATTRIBUTE, "dark");
      isPrintingDark = false;
    };

    window.addEventListener("beforeprint", printInLight);
    window.addEventListener("afterprint", restoreDark);

    return () => {
      window.removeEventListener("beforeprint", printInLight);
      window.removeEventListener("afterprint", restoreDark);
      restoreDark();
    };
  }, []);
}
