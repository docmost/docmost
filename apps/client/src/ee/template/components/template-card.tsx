import { Button, Card, ActionIcon, Menu, Group } from "@mantine/core";
import {
  IconDots,
  IconEdit,
  IconTrash,
  IconFileText,
} from "@tabler/icons-react";
import { ITemplate } from "@/ee/template/types/template.types";
import { useTranslation } from "react-i18next";
import { Tag } from "@/components/ui/tag";
import classes from "./template-card.module.css";

type TemplateCardProps = {
  template: ITemplate;
  spaceName?: string;
  onPreview: (template: ITemplate) => void;
  onUse: (template: ITemplate) => void;
  onEdit?: (template: ITemplate) => void;
  onDelete?: (template: ITemplate) => void;
  canManage?: boolean;
  useLoading?: boolean;
};

export default function TemplateCard({
  template,
  spaceName,
  onPreview,
  onUse,
  onEdit,
  onDelete,
  canManage,
  useLoading,
}: TemplateCardProps) {
  const { t } = useTranslation();

  return (
    <Card
      withBorder
      padding="md"
      className={classes.card}
      role="button"
      tabIndex={0}
      aria-label={t("Preview template: {{title}}", { title: template.title })}
      onClick={() => onPreview(template)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPreview(template);
        }
      }}
    >
      <Group justify="space-between" wrap="nowrap">
        <div className={classes.icon}>
          {template.icon ? template.icon : <IconFileText size={16} />}
        </div>

        <Group gap={6} wrap="nowrap" className={classes.actions}>
          <Button
            size="xs"
            loading={useLoading}
            variant="filled"
            onClick={(e) => {
              e.stopPropagation();
              onUse(template);
            }}
          >
            {t("Use")}
          </Button>
          {canManage && (
            <Menu width={150} shadow="md" withArrow>
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={(e) => e.stopPropagation()}
                  aria-label={t("Template menu")}
                >
                  <IconDots size={16} />
                </ActionIcon>
              </Menu.Target>

              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<IconEdit size={16} />}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit?.(template);
                  }}
                >
                  {t("Edit")}
                </Menu.Item>
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={16} />}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete?.(template);
                  }}
                >
                  {t("Delete")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      </Group>

      <div className={classes.title}>{template.title}</div>

      <div className={classes.footer}>
        <Tag>{template.spaceId ? spaceName || t("Space") : t("Global")}</Tag>
      </div>
    </Card>
  );
}
