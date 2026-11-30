import { memo, useSyncExternalStore } from "react";
import { ActionIcon, Button, Menu, Tooltip } from "@mantine/core";
import {
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { TimelineZoom } from "@/ee/base/types/base.types";
import {
  TIMELINE_ZOOMS,
  formatPeriod,
  type TimelineScale,
} from "@/ee/base/services/timeline-scale";
import type { TimelineVisibleDays } from "@/ee/base/components/timeline/use-timeline-viewport";
import { RadioMenuItem } from "@/components/ui/radio-menu-item";
import classes from "@/ee/base/styles/calendar.module.css";

type TimelineHeaderProps = {
  scale: TimelineScale;
  locale: string;
  subscribeVisible: (listener: () => void) => () => void;
  getVisibleDays: () => TimelineVisibleDays;
  onZoomChange: (zoom: TimelineZoom) => void;
  onStep: (direction: 1 | -1) => void;
  onToday: () => void;
};

export const TimelineHeader = memo(function TimelineHeader({
  scale,
  locale,
  subscribeVisible,
  getVisibleDays,
  onZoomChange,
  onStep,
  onToday,
}: TimelineHeaderProps) {
  const { t } = useTranslation();
  const period = useSyncExternalStore(subscribeVisible, () =>
    formatPeriod(scale, getVisibleDays().startDay, locale),
  );
  const zoomLabels: Record<TimelineZoom, string> = {
    hours: t("Hours"),
    day: t("Day"),
    week: t("Week"),
    twoWeeks: t("2 weeks"),
    month: t("Month"),
    quarter: t("Quarter"),
    year: t("Year"),
    fiveYears: t("5 years"),
  };
  const zoomLabel = zoomLabels[scale.zoom];

  return (
    <>
      <div className={classes.headerStart}>
        <div className={classes.title}>{period}</div>
      </div>
      <div className={classes.headerEnd}>
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <Button
              variant="subtle"
              color="gray"
              size="xs"
              rightSection={<IconChevronDown size={14} />}
              aria-label={t("Zoom: {{level}}", { level: zoomLabel })}
            >
              {zoomLabel}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {TIMELINE_ZOOMS.map((zoom) => (
              <Menu.Item
                key={zoom}
                component={RadioMenuItem}
                aria-checked={zoom === scale.zoom}
                rightSection={zoom === scale.zoom ? <IconCheck size={14} aria-hidden /> : null}
                onClick={() => onZoomChange(zoom)}
              >
                {zoomLabels[zoom]}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
        <div className={classes.navigation}>
          <Tooltip label={t("Earlier")} withinPortal>
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label={t("Earlier")}
              onClick={() => onStep(-1)}
            >
              <IconChevronLeft size={18} />
            </ActionIcon>
          </Tooltip>
          <Button variant="default" size="xs" onClick={onToday}>
            {t("Today")}
          </Button>
          <Tooltip label={t("Later")} withinPortal>
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label={t("Later")}
              onClick={() => onStep(1)}
            >
              <IconChevronRight size={18} />
            </ActionIcon>
          </Tooltip>
        </div>
      </div>
    </>
  );
});
