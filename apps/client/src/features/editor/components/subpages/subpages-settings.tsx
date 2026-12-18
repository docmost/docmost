import { Checkbox, Group, Select, Text, TextInput } from "@mantine/core";
import type { SubpagesAttributes, SubpagesSortBy } from "@docmost/editor-ext";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getPageListSettingsChanges,
  PageListSettingsModal,
} from "../common/page-list-settings";

type SubpagesSettingsValues = Required<SubpagesAttributes>;

export function SubpagesSettings({
  initial,
  defaultHeading,
  onSave,
  onClose,
}: {
  initial: SubpagesSettingsValues;
  defaultHeading: string;
  onSave: (changes: Partial<SubpagesSettingsValues>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);

  return (
    <PageListSettingsModal
      title={t("Subpages")}
      description={t("List the pages nested under this page.")}
      canSave
      onClose={onClose}
      onSave={() =>
        onSave(
          getPageListSettingsChanges(initial, {
            ...draft,
            heading: draft.heading.trim(),
          }),
        )
      }
      display={
        <>
          <Select
            label={t("Sort by")}
            allowDeselect={false}
            value={draft.sortBy}
            data={[
              { value: "default", label: t("Manual") },
              { value: "title-asc", label: t("Title") },
              { value: "recent", label: t("Last updated") },
            ]}
            onChange={(value) => {
              if (value) setDraft({ ...draft, sortBy: value as SubpagesSortBy });
            }}
            comboboxProps={{ withinPortal: false }}
          />
          <TextInput
            label={
              <Group component="span" justify="space-between" gap="xs">
                {t("Heading")}
                <Text component="span" size="sm" c="dimmed" aria-hidden>
                  {t("Optional")}
                </Text>
              </Group>
            }
            labelProps={{ w: "100%" }}
            placeholder={defaultHeading}
            value={draft.heading}
            onChange={(event) =>
              setDraft({ ...draft, heading: event.currentTarget.value })
            }
          />
          <Checkbox
            label={t("Show heading")}
            checked={!draft.hideHeading}
            onChange={(event) =>
              setDraft({ ...draft, hideHeading: !event.currentTarget.checked })
            }
          />
        </>
      }
    />
  );
}
