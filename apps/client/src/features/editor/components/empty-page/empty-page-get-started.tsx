import { lazy, Suspense, useEffect, useState } from "react";
import { Button, Menu, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconTable,
  IconLayoutKanban,
  IconCalendar,
  IconForms,
  IconTemplate,
  IconChevronDown,
  type TablerIcon,
} from "@tabler/icons-react";
import { IconChartGantt } from "@/components/icons/icon-chart-gantt";
import { useTranslation } from "react-i18next";
import { useAtomValue } from "jotai";
import { ErrorBoundary } from "react-error-boundary";
import { useConvertPageToBaseMutation } from "@/ee/base/queries/base-query";
import type { BaseTemplate } from "@/ee/base/types/base.types";
import {
  pageEditorAtom,
  titleEditorAtom,
  yjsSyncedAtom,
} from "@/features/editor/atoms/editor-atoms";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";
import { Feature } from "@/ee/features";
import { ITemplate, type TemplateVariableValues } from "@/ee/template/types/template.types";
import { applyTemplate } from "@/ee/template/services/template-service.ts";
import { applyTemplateToPage } from "@/ee/template/template.utils";
import { isBetaBaseForms } from "@/lib/config.ts";
import classes from "./empty-page-get-started.module.css";

const TemplatePickerModal = lazy(
  () => import("@/ee/template/components/template-picker-modal"),
);

type EmptyPageGetStartedProps = {
  pageId: string;
  spaceId: string;
  editable: boolean;
};

export function EmptyPageGetStarted({
  pageId,
  spaceId,
  editable,
}: EmptyPageGetStartedProps) {
  const { t } = useTranslation();
  const editor = useAtomValue(pageEditorAtom);
  const titleEditor = useAtomValue(titleEditorAtom);
  const isSynced = useAtomValue(yjsSyncedAtom);
  const hasBases = useHasFeature(Feature.BASES);
  const hasTimeline = useHasFeature(Feature.BASE_TIMELINE);
  const hasTemplates = useHasFeature(Feature.TEMPLATES);
  const upgradeLabel = useUpgradeLabel();
  const convertMutation = useConvertPageToBaseMutation();
  const [
    templatePickerOpened,
    { open: openTemplatePicker, close: closeTemplatePicker },
  ] = useDisclosure(false);

  const [isEmpty, setIsEmpty] = useState(false);
  useEffect(() => {
    if (!editor) return;
    const sync = () => setIsEmpty(editor.isEmpty);
    sync();
    editor.on("update", sync);
    editor.on("create", sync);
    return () => {
      editor.off("update", sync);
      editor.off("create", sync);
    };
  }, [editor]);

  const handleUseTemplate = async (
    selected: ITemplate,
    variableValues?: TemplateVariableValues,
  ) => {
    if (!editor || editor.isDestroyed || !titleEditor || titleEditor.isDestroyed) {
      return false;
    }
    if (!editor.isEmpty) {
      notifications.show({
        message: t("This page is no longer empty"),
        color: "red",
      });
      return false;
    }

    let template: ITemplate;
    try {
      template = await applyTemplate({ template: selected, pageId, variableValues });
    } catch (error) {
      notifications.show({
        message: t(error.response?.data?.message || "Failed to load template"),
        color: "red",
      });
      return false;
    }

    if (editor.isDestroyed || titleEditor.isDestroyed) {
      return false;
    }

    if (!applyTemplateToPage(editor, titleEditor, template)) {
      notifications.show({
        message: t("This page is no longer empty"),
        color: "red",
      });
      return false;
    }
    return true;
  };

  const baseItems: {
    key: string;
    label: string;
    icon: TablerIcon;
    color: string;
    template?: BaseTemplate;
    locked?: boolean;
  }[] = [
    { key: "table", label: t("Table"), icon: IconTable, color: "blue" },
    { key: "kanban", label: t("Kanban"), icon: IconLayoutKanban, color: "violet", template: "kanban" },
    { key: "calendar", label: t("Calendar"), icon: IconCalendar, color: "orange", template: "calendar" },
    {
      key: "timeline",
      label: t("Timeline"),
      icon: IconChartGantt,
      color: "teal",
      template: "timeline",
      locked: !hasTimeline,
    },
    ...(isBetaBaseForms()
      ? [{ key: "form", label: t("Form"), icon: IconForms, color: "green", template: "form" as const }]
      : []),
  ];

  const showChips =
    editable && !!editor && isSynced && isEmpty && (hasBases || hasTemplates);

  return (
    <>
      {showChips && (
        <div className={classes.wrapper} contentEditable={false}>
          <span className={classes.label}>{t("Get started with")}</span>
          <div className={classes.chipRow}>
            {hasBases && (
              <Menu position="bottom-start" width={200}>
                <Menu.Target>
                  <Button
                    variant="subtle"
                    color="gray"
                    size="sm"
                    radius="md"
                    className={classes.chip}
                    leftSection={<IconTable size={18} color="var(--mantine-color-blue-6)" />}
                    rightSection={<IconChevronDown size={14} color="var(--mantine-color-dimmed)" />}
                    disabled={convertMutation.isPending}
                  >
                    {t("Base")}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  {baseItems.map((item) => (
                    <Tooltip
                      key={item.key}
                      label={upgradeLabel}
                      disabled={!item.locked}
                      position="right"
                    >
                      <Menu.Item
                        leftSection={
                          <item.icon size={18} color={`var(--mantine-color-${item.color}-6)`} />
                        }
                        rightSection={item.locked && <UpgradeBadge label={t("Enterprise")} />}
                        aria-disabled={item.locked}
                        closeMenuOnClick={!item.locked}
                        style={{ opacity: item.locked ? 0.7 : undefined }}
                        onClick={() => {
                          if (!item.locked)
                            convertMutation.mutate({ pageId, template: item.template });
                        }}
                      >
                        {item.label}
                      </Menu.Item>
                    </Tooltip>
                  ))}
                </Menu.Dropdown>
              </Menu>
            )}
            {hasTemplates && (
              <Button
                variant="subtle"
                color="gray"
                size="sm"
                radius="md"
                className={classes.chip}
                leftSection={<IconTemplate size={18} color="var(--mantine-color-pink-6)" />}
                onClick={openTemplatePicker}
              >
                {t("Template")}
              </Button>
            )}
          </div>
        </div>
      )}

      {hasTemplates && templatePickerOpened && (
        <ErrorBoundary fallbackRender={() => null}>
          <Suspense fallback={null}>
            <TemplatePickerModal
              opened={templatePickerOpened}
              onClose={closeTemplatePicker}
              initialSpaceId={spaceId}
              onUse={handleUseTemplate}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
