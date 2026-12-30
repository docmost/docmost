import { sanitizeHttpUrl } from "@docmost/editor-ext";

type PrintLabelProps = {
  label: string;
  href?: string;
};

export function PrintLabel({ label, href }: PrintLabelProps) {
  const url = href ? sanitizeHttpUrl(href) : "";

  return (
    <div className="print-only">
      {url ? <a href={url}>{label}</a> : label}
    </div>
  );
}
