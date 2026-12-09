import { DEFAULT_THEME, rem, Title } from "@mantine/core";
import type { MantineThemeOverride, TitleProps } from "@mantine/core";
import { docmostFontStack, docmostType } from "../tokens";

const headingSize = (role: "pageTitle" | "sectionTitle") => ({
  fontSize: rem(docmostType[role].size),
  lineHeight: String(docmostType[role].lineHeight),
});

// h2 and h3 are page titles, h4 to h6 section titles. h1 keeps Mantine's size and weight for display text.
export const docmostHeadings = {
  fontFamily: docmostFontStack,
  fontWeight: String(docmostType.pageTitle.weight),
  sizes: {
    h1: { ...DEFAULT_THEME.headings.sizes.h1, fontWeight: DEFAULT_THEME.headings.fontWeight },
    h2: headingSize("pageTitle"),
    h3: headingSize("pageTitle"),
    h4: headingSize("sectionTitle"),
    h5: headingSize("sectionTitle"),
    h6: headingSize("sectionTitle"),
  },
} satisfies MantineThemeOverride["headings"];

// Docmost letter-spacing for a Title's heading size; none for h1, custom sizes or an fz override.
export function titleLetterSpacing({ order, size, fz }: Pick<TitleProps, "order" | "size" | "fz">) {
  if (fz !== undefined) return undefined;
  const heading = size ?? `h${order ?? 1}`;
  if (heading === "h2" || heading === "h3") return docmostType.pageTitle.letterSpacing;
  if (heading === "h4" || heading === "h5" || heading === "h6") return docmostType.sectionTitle.letterSpacing;
  return undefined;
}

export const titleTheme = Title.extend({
  styles: (_theme, props) => {
    const letterSpacing = titleLetterSpacing(props);
    return letterSpacing ? { root: { letterSpacing } } : {};
  },
});
