import { useState, useMemo } from "react";
import { Group, UnstyledButton, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { IBaseProperty } from "@/ee/base/types/base.types";
import { SearchInput } from "@/components/ui/search-input";
import classes from "@/ee/base/styles/formula.module.css";

export function PropertyChipRow({
  properties,
  onInsert,
}: {
  properties: IBaseProperty[];
  onInsert: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return properties;
    return properties.filter((p) => p.name.toLowerCase().includes(q));
  }, [properties, query]);

  return (
    <div>
      <Group justify="space-between" mb={8}>
        <Text size="xs" fw={600} style={{ color: "light-dark(var(--mantine-color-gray-7), var(--dds-text-secondary))" }}>
          Properties
        </Text>
        <SearchInput
          placeholder="Search"
          aria-label={t("Search")}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          w={140}
        />
      </Group>
      {visible.length === 0 ? (
        <Text size="xs" c="dimmed" py={6}>
          No matches.
        </Text>
      ) : (
        <Group gap={6}>
          {visible.map((p) => (
            <UnstyledButton
              key={p.id}
              onClick={() => onInsert(p.name)}
              className={classes.propChip}
            >
              {p.name}
            </UnstyledButton>
          ))}
        </Group>
      )}
    </div>
  );
}
