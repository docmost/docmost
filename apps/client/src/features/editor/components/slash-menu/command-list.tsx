import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CommandListProps,
  SlashMenuItemType,
} from "@/features/editor/components/slash-menu/types";
import {
  ActionIcon,
  Group,
  Paper,
  ScrollArea,
  Text,
  Tooltip,
  UnstyledButton,
  VisuallyHidden,
} from "@mantine/core";
import classes from "./slash-menu.module.css";
import bubble from "../bubble-menu/bubble-menu.module.css";
import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { useAtomValue } from "jotai";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";

const CommandList = ({
  items,
  command,
  editor,
  embedded = false,
}: Pick<CommandListProps, "items" | "command"> & {
  editor: { isDestroyed: boolean };
  range?: CommandListProps["range"];
  embedded?: boolean;
}) => {
  const { t } = useTranslation();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [countAnnouncement, setCountAnnouncement] = useState("");
  const [selectionAnnouncement, setSelectionAnnouncement] = useState("");

  const hasBases = useHasFeature(Feature.BASES);
  const entitlements = useAtomValue(entitlementAtom);
  const upgradeLabel = useUpgradeLabel();
  // Without the bases entitlement the item stays visible but inert; an
  // expired license the client can't detect falls through to a handled
  // create failure.
  const isItemDisabled = (item: SlashMenuItemType) =>
    (!hasBases && item.requiresBases === true) ||
    (!!item.requiresFeature &&
      !entitlements?.features?.includes(item.requiresFeature));

  const flatItems = useMemo(() => {
    return Object.values(items).flat();
  }, [items]);

  const selectItem = useCallback(
    (index: number) => {
      const item = flatItems[index];
      if (item && !isItemDisabled(item)) {
        command(item);
      }
    },
    [command, flatItems, hasBases, entitlements],
  );

  useEffect(() => {
    const navigationKeys = ["ArrowUp", "ArrowDown", "Enter"];
    const onKeyDown = (e: KeyboardEvent) => {
      if (editor.isDestroyed) return;
      if (navigationKeys.includes(e.key)) {
        e.preventDefault();

        if (e.key === "ArrowUp") {
          setSelectedIndex(
            (selectedIndex + flatItems.length - 1) % flatItems.length,
          );
          return true;
        }

        if (e.key === "ArrowDown") {
          setSelectedIndex((selectedIndex + 1) % flatItems.length);
          return true;
        }

        if (e.key === "Enter") {
          selectItem(selectedIndex);
          return true;
        }
        return false;
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [editor, flatItems, selectedIndex, setSelectedIndex, selectItem]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [flatItems]);

  useEffect(() => {
    if (flatItems.length === 0) {
      setCountAnnouncement("");
      return;
    }
    setCountAnnouncement(
      t("{{count}} command available", { count: flatItems.length }),
    );
  }, [flatItems.length, t]);

  useEffect(() => {
    const item = flatItems[selectedIndex];
    if (!item) {
      setSelectionAnnouncement("");
      return;
    }
    setSelectionAnnouncement(`${t(item.title)}, ${t(item.description)}`);
  }, [selectedIndex, flatItems, t]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const item = viewport.querySelector(`[data-item-index="${selectedIndex}"]`);
    if (!item) return;
    // Only scroll the list. The floating panel may still be positioning itself.
    const bounds = viewport.getBoundingClientRect();
    const row = item.getBoundingClientRect();
    if (selectedIndex === 0) viewport.scrollTop = 0;
    else if (row.top < bounds.top) viewport.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) viewport.scrollTop += row.bottom - bounds.bottom;
  }, [selectedIndex]);

  const ListScroll = embedded ? ScrollArea.Autosize : ScrollArea;
  let nextIndex = 0;

  return flatItems.length > 0 ? (
    <Paper
      id="slash-command"
      shadow={embedded ? undefined : "md"}
      p={embedded ? 0 : "xs"}
      withBorder={!embedded}
      role="listbox"
      aria-label={t("Slash commands")}
      aria-activedescendant={`slash-command-option-${selectedIndex}`}
    >
      <VisuallyHidden role="status" aria-live="polite" aria-atomic="true">
        {countAnnouncement}
      </VisuallyHidden>
      <VisuallyHidden role="status" aria-live="polite" aria-atomic="true">
        {selectionAnnouncement}
      </VisuallyHidden>
      <ListScroll
        viewportRef={viewportRef}
        h={embedded ? undefined : 350}
        mah={embedded ? "min(350px, 44dvh)" : undefined}
        w={embedded ? "100%" : 270}
        scrollbarSize={8}
        overscrollBehavior="contain"
      >
        {Object.entries(items).map(([category, categoryItems]) => (
          <div key={category} role="group" aria-label={category}>
            <Text
              c="dimmed"
              mb={embedded ? 0 : 4}
              fw={500}
              tt="capitalize"
              className={embedded ? bubble.menuLabel : undefined}
            >
              {category}
            </Text>
            {categoryItems.map((item: SlashMenuItemType) => {
              const itemIndex = nextIndex++;
              const selected = itemIndex === selectedIndex;
              const disabled = isItemDisabled(item);
              return (
                <Tooltip
                  key={itemIndex}
                  label={upgradeLabel}
                  disabled={!disabled}
                  position="right"
                >
                  <UnstyledButton
                    data-item-index={itemIndex}
                    id={`slash-command-option-${itemIndex}`}
                    role="option"
                    aria-selected={selected}
                    aria-disabled={disabled}
                    onClick={() => selectItem(itemIndex)}
                    data-selected={(embedded && selected) || undefined}
                    className={clsx(embedded ? bubble.menuItem : classes.menuBtn, {
                      [classes.selectedItem]: !embedded && selected,
                      [classes.gatedItem]: disabled,
                    })}
                  >
                    {embedded ? (
                      <>
                        <item.icon size={16} />
                        <span className={bubble.menuItemLabel}>{t(item.title)}</span>
                        {disabled && <UpgradeBadge />}
                      </>
                    ) : (
                      <Group wrap="nowrap">
                        <ActionIcon variant="default" component="div" aria-hidden="true">
                          <item.icon size={18} />
                        </ActionIcon>

                        <div style={{ flex: 1 }}>
                          <Text size="sm" fw={500}>
                            {t(item.title)}
                          </Text>

                          <Text c="dimmed" size="xs">
                            {t(item.description)}
                          </Text>
                        </div>

                        {disabled && <UpgradeBadge />}
                      </Group>
                    )}
                  </UnstyledButton>
                </Tooltip>
              );
            })}
          </div>
        ))}
      </ListScroll>
    </Paper>
  ) : null;
};

export default CommandList;
