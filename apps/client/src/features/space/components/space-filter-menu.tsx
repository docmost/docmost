import { ReactNode, useMemo, useState } from "react";
import {
  Avatar,
  Divider,
  Group,
  Menu,
  ScrollArea,
  Text,
  getDefaultZIndex,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import {
  useGetSpacesQuery,
  useUnlistedSpaceQuery,
} from "@/features/space/queries/space-query";
import { includeSpace } from "@/features/space/space.utils";
import { RadioMenuItem } from "@/components/ui/radio-menu-item";
import { OptionCheck } from "@/components/ui/option-check";
import { SearchInput } from "@/components/ui/search-input";
import { SpaceAvatar } from "./space-avatar";
import classes from "./space-filter-menu.module.css";

type SpaceFilterMenuProps = {
  value: string | null;
  onChange: (spaceId: string | null) => void;
  children: ReactNode;
  width?: number;
  position?:
    | "bottom-start"
    | "bottom-end"
    | "bottom"
    | "top-start"
    | "top-end"
    | "top";
  zIndex?: number;
  currentSpaceId?: string | null;
};

export function SpaceFilterMenu({
  value,
  onChange,
  children,
  width = 280,
  position = "bottom-end",
  zIndex,
  currentSpaceId,
}: SpaceFilterMenuProps) {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery] = useDebouncedValue(searchQuery, 300);

  const { data: spacesData } = useGetSpacesQuery({
    limit: 100,
    query: debouncedQuery,
  });
  const { data: selectedSpace } = useUnlistedSpaceQuery(
    value,
    spacesData?.items,
  );
  const { data: currentSpace } = useUnlistedSpaceQuery(
    currentSpaceId,
    spacesData?.items,
  );

  const orderedSpaces = useMemo(() => {
    const spaces = includeSpace(
      includeSpace(spacesData?.items ?? [], currentSpace),
      selectedSpace,
    );
    if (!value) return spaces;
    return [...spaces].sort((a, b) => {
      if (a.id === value) return -1;
      if (b.id === value) return 1;
      return 0;
    });
  }, [spacesData, currentSpace, selectedSpace, value]);

  return (
    <Menu shadow="md" width={width} position={position} zIndex={zIndex}>
      <Menu.Target>{children}</Menu.Target>
      <Menu.Dropdown>
        <SearchInput
          placeholder={t("Find a space")}
          aria-label={t("Find a space")}
          data-autofocus
          autoFocus
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          variant="filled"
          styles={{ input: { marginBottom: 8 } }}
        />

        <ScrollArea.Autosize mah={280} scrollbars="y">
          <Menu.Item
            component={RadioMenuItem}
            aria-checked={!value}
            onClick={() => onChange(null)}
          >
            <Group flex="1" gap="xs">
              <Avatar
                color="initials"
                variant="filled"
                name={t("All spaces")}
                size={20}
                classNames={{ placeholder: classes.allSpacesAvatar }}
              />
              <div style={{ flex: 1 }}>
                <Text size="sm" fw={500}>
                  {t("All spaces")}
                </Text>
                <Text size="xs" c="dimmed">
                  {t("Search in all your spaces")}
                </Text>
              </div>
              {!value && <OptionCheck />}
            </Group>
          </Menu.Item>

          <Divider my="xs" />

          {orderedSpaces.map((space) => (
            <Menu.Item
              key={space.id}
              component={RadioMenuItem}
              aria-checked={value === space.id}
              onClick={() => onChange(space.id)}
            >
              <Group flex="1" gap="xs">
                <SpaceAvatar name={space.name} logo={space.logo} />
                <Text size="sm" fw={500} style={{ flex: 1 }} truncate>
                  {space.name}
                </Text>
                {value === space.id && <OptionCheck />}
              </Group>
            </Menu.Item>
          ))}
        </ScrollArea.Autosize>
      </Menu.Dropdown>
    </Menu>
  );
}

export const SPACE_FILTER_MENU_MAX_Z = getDefaultZIndex("max");
