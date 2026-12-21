import { UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { MicrosoftFileItem } from "@docmost/editor-ext";
import { FileEmbed, FilePager } from "@/features/integration/components/file-embed";
import { microsoftApp, microsoftAppIcon } from "@/features/microsoft/utils/microsoft-app";
import { FilePreviewFrame } from "./file-preview-frame";
import classes from "./microsoft-file.module.css";

type Props = {
  items: MicrosoftFileItem[];
  onFullscreen: (item: MicrosoftFileItem) => void;
  actions?: ReactNode;
};

export function FileCarousel({ items, onFullscreen, actions }: Props) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const active = Math.min(index, items.length - 1);
  const item = items[active];
  const app = microsoftApp(item.webUrl);
  const multiple = items.length > 1;
  const previous = (active - 1 + items.length) % items.length;
  const next = (active + 1) % items.length;

  return (
    <FileEmbed
      app={app}
      icon={microsoftAppIcon(app, 18)}
      actions={actions}
      onKeyDown={
        multiple
          ? (event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              event.stopPropagation();
              setIndex(event.key === "ArrowLeft" ? previous : next);
            }
          : undefined
      }
      pager={
        multiple && (
          <FilePager
            index={active}
            count={items.length}
            previousLabel={t("Previous file: {{name}}", {
              name: items[previous].name || items[previous].webUrl,
            })}
            nextLabel={t("Next file: {{name}}", { name: items[next].name || items[next].webUrl })}
            previous={() => setIndex(previous)}
            next={() => setIndex(next)}
          />
        )
      }
      shortcuts={
        multiple && (
          <div className={classes.dots}>
            {items.map((file, i) => (
              <UnstyledButton
                key={`${file.driveId}:${file.itemId}`}
                className={classes.dot}
                aria-pressed={active === i}
                aria-label={file.name || file.webUrl}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        )
      }
    >
      <FilePreviewFrame key={`${item.driveId}:${item.itemId}`} item={item} onFullscreen={onFullscreen} />
    </FileEmbed>
  );
}
