import { NodeViewWrapper } from "@tiptap/react";
import {
  Card,
  Group,
  Text,
  Badge,
  Avatar,
  Skeleton,
  Anchor,
  Stack,
  Button,
} from "@mantine/core";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import { describeIntegrationLink, isHttpUrl, isCloudStorageProvider, sanitizeCloudStorageUrl } from "@docmost/editor-ext";
import { withStorageLinkAccess } from "@/features/cloud-storage/storage-link-access";
import { storageLinkReferenceUrl } from "@/features/cloud-storage/storage-service";
import { getIntegrationIcon } from "@/features/integration/components/integration-icons";
import { getOAuthAuthorizeUrl } from "@/features/integration/services/integration-service";
import { fileTypeIcon } from "@/features/microsoft/utils/file-type-icon";
import { microsoftApp, microsoftAppIcon } from "@/features/microsoft/utils/microsoft-app";
import {
  convertCardToMicrosoftEmbed,
  isEmbeddableMicrosoftKind,
} from "@/features/microsoft/utils/convert-card";
import { timeAgo } from "@/lib/time";
import { convertStorageCard } from "@/features/cloud-storage/storage-editor";
import { useUnfurl } from "./use-unfurl";
import { badgeTextColor, toBadgeColor } from "./badge-color";
import classes from "./integration-card-view.module.css";

const SLACK_TEXT_CLAMP_LINES = 4;

function SlackMessageCard({
  url,
  unfurlData,
  onSelect,
}: {
  url: string;
  unfurlData: Record<string, any>;
  onSelect: React.MouseEventHandler<HTMLElement>;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const meta = unfurlData.metadata ?? {};
  const postedAt = meta.ts ? new Date(parseFloat(meta.ts) * 1000) : null;
  const text: string = unfurlData.description ?? "";
  const isLong =
    text.length > 280 || text.split("\n").length > SLACK_TEXT_CLAMP_LINES;

  const footer = [
    meta.replyCount
      ? `${meta.replyCount} ${meta.replyCount === 1 ? t("reply") : t("replies")}`
      : null,
    unfurlData.status,
    meta.teamName,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <NodeViewWrapper data-drag-handle="" onClickCapture={onSelect}>
      <Card className={classes.card} withBorder padding="sm" radius="sm">
        <Group gap="sm" wrap="nowrap" align="flex-start">
          <Avatar
            src={unfurlData.authorAvatarUrl}
            size={28}
            radius="xl"
            style={{ flexShrink: 0 }}
          >
            {(unfurlData.author ?? "?").charAt(0)}
          </Avatar>

          <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
            <Group gap={6} wrap="nowrap">
              <Text size="sm" fw={600} truncate>
                {unfurlData.author}
              </Text>
              {postedAt && (
                <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
                  {timeAgo(postedAt)}
                </Text>
              )}
            </Group>

            {text && (
              <Text
                size="sm"
                lineClamp={expanded ? undefined : SLACK_TEXT_CLAMP_LINES}
                style={{ whiteSpace: "pre-wrap" }}
              >
                {text}
              </Text>
            )}

            {isLong && (
              <Text
                size="xs"
                fw={600}
                role="button"
                tabIndex={0}
                aria-expanded={expanded}
                style={{ cursor: "pointer", width: "fit-content" }}
                onClick={() => setExpanded((v) => !v)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setExpanded((v) => !v);
                  }
                }}
              >
                {expanded ? t("show less") : t("show more")}
              </Text>
            )}

            {footer && (
              <Text size="xs" c="dimmed" truncate>
                {footer}
              </Text>
            )}
          </Stack>

          <Anchor
            data-integration-action="open"
            href={url}
            target="_blank"
            rel="noopener"
            aria-label={t("Open in Slack")}
            style={{ flexShrink: 0, lineHeight: 0 }}
          >
            {getIntegrationIcon("slack", 18)}
          </Anchor>
        </Group>
      </Card>
    </NodeViewWrapper>
  );
}

function JiraIssueCard({
  url,
  unfurlData,
  onSelect,
}: {
  url: string;
  unfurlData: Record<string, any>;
  onSelect: React.MouseEventHandler<HTMLElement>;
}) {
  const { t } = useTranslation();
  const meta = unfurlData.metadata ?? {};

  const infoLine = [
    meta.issueKey,
    unfurlData.author
      ? t("Assigned to {{name}}", { name: unfurlData.author })
      : t("Unassigned"),
    meta.updatedAt
      ? t("Updated {{time}}", { time: timeAgo(new Date(meta.updatedAt)) })
      : null,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <NodeViewWrapper data-drag-handle="" onClickCapture={onSelect}>
      <Card
        className={classes.card}
        withBorder
        padding="sm"
        radius="sm"
        component="a"
        href={url}
        target="_blank"
        rel="noopener"
        style={{ textDecoration: "none", color: "inherit" }}
      >
        <Group gap="sm" wrap="nowrap">
          {unfurlData.authorAvatarUrl ? (
            <Avatar
              src={unfurlData.authorAvatarUrl}
              size={28}
              radius="xl"
              style={{ flexShrink: 0 }}
            />
          ) : (
            <div style={{ flexShrink: 0 }}>
              {getIntegrationIcon("jira", 28)}
            </div>
          )}

          <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
            <Group gap="xs" wrap="nowrap">
              <Text size="sm" fw={600} truncate>
                {unfurlData.title}
              </Text>
              {unfurlData.status && (
                <Badge
                  size="xs"
                  variant="light"
                  color={toBadgeColor(unfurlData.statusColor)}
                  c={badgeTextColor(toBadgeColor(unfurlData.statusColor))}
                  style={{ flexShrink: 0 }}
                >
                  {unfurlData.status}
                </Badge>
              )}
            </Group>

            <Group gap={4} wrap="nowrap">
              {meta.issueTypeIconUrl && (
                <img
                  src={meta.issueTypeIconUrl}
                  width={14}
                  height={14}
                  alt=""
                  style={{ flexShrink: 0 }}
                />
              )}
              <Text size="xs" c="dimmed" truncate>
                {infoLine}
              </Text>
            </Group>
          </Stack>

          <div style={{ flexShrink: 0, alignSelf: "center" }}>
            {getIntegrationIcon("jira", 18)}
          </div>
        </Group>
      </Card>
    </NodeViewWrapper>
  );
}

function FigmaFileCard({
  url,
  unfurlData,
  onSelect,
}: {
  url: string;
  unfurlData: Record<string, any>;
  onSelect: React.MouseEventHandler<HTMLElement>;
}) {
  const { t } = useTranslation();
  // Figma thumbnail urls are pre-signed and expire.
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const meta = unfurlData.metadata ?? {};
  const thumbnailUrl: string | undefined = meta.thumbnailUrl;
  const showThumbnail = Boolean(thumbnailUrl) && !thumbnailFailed;

  const subtitle = [
    unfurlData.author
      ? t("Last modified by {{name}}", { name: unfurlData.author })
      : unfurlData.description,
    meta.lastModified ? timeAgo(new Date(meta.lastModified)) : null,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <NodeViewWrapper data-drag-handle="" onClickCapture={onSelect}>
      <Card
        className={classes.card}
        withBorder
        padding="sm"
        radius="sm"
        component="a"
        href={url}
        target="_blank"
        rel="noopener"
        style={{ textDecoration: "none", color: "inherit" }}
      >
        {showThumbnail && (
          <Card.Section withBorder>
            <img
              src={thumbnailUrl}
              alt=""
              loading="lazy"
              className={classes.thumbnail}
              onError={() => setThumbnailFailed(true)}
            />
          </Card.Section>
        )}

        <Group gap="sm" wrap="nowrap" mt={showThumbnail ? "sm" : undefined}>
          <Avatar
            src={unfurlData.authorAvatarUrl}
            size={28}
            radius="xl"
            style={{ flexShrink: 0 }}
          >
            {(unfurlData.author ?? unfurlData.title ?? "F").charAt(0)}
          </Avatar>

          <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
            <Text size="sm" fw={600} truncate>
              {unfurlData.title}
            </Text>
            {subtitle && (
              <Text size="xs" c="dimmed" truncate>
                {subtitle}
              </Text>
            )}
          </Stack>

          <div style={{ flexShrink: 0, alignSelf: "center" }}>
            {getIntegrationIcon("figma", 18)}
          </div>
        </Group>
      </Card>
    </NodeViewWrapper>
  );
}

function StorageFileCard({
  provider,
  url,
  unfurlData,
  onSelect,
  onEmbed,
}: {
  provider: string;
  url: string;
  unfurlData: Record<string, any>;
  onSelect: React.MouseEventHandler<HTMLElement>;
  onEmbed?: () => void;
}) {
  const { t } = useTranslation();
  const meta = unfurlData.metadata ?? {};

  const subtitle = [
    unfurlData.description,
    unfurlData.author ? t("Last modified by {{name}}", { name: unfurlData.author }) : null,
    meta.lastModifiedDateTime || meta.modifiedAt ? timeAgo(new Date(meta.lastModifiedDateTime ?? meta.modifiedAt)) : null,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <NodeViewWrapper data-drag-handle="" onClickCapture={onSelect}>
      <Card
        className={classes.card}
        withBorder
        padding="sm"
        radius="sm"
        component="a"
        href={url}
        target="_blank"
        rel="noopener"
        style={{ textDecoration: "none", color: "inherit" }}
      >
        <Group gap="sm" wrap="nowrap">
          <div style={{ flexShrink: 0 }}>
            {fileTypeIcon({ name: meta.name ?? unfurlData.title, mimeType: meta.mimeType, kind: meta.kind, size: 28 })}
          </div>

          <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
            <Text size="sm" fw={600} truncate>
              {unfurlData.title}
            </Text>
            {subtitle && (
              <Text size="xs" c="dimmed" truncate>
                {subtitle}
              </Text>
            )}
          </Stack>

          {onEmbed && isEmbeddableMicrosoftKind(meta) && (
            <Button
              size="compact-xs"
              variant="light"
              style={{ flexShrink: 0 }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onEmbed();
              }}
            >
              {t("Embed")}
            </Button>
          )}

          <div style={{ flexShrink: 0, alignSelf: "center" }}>
            {provider === "microsoft_365" ? microsoftAppIcon(microsoftApp(url), 18) : getIntegrationIcon(provider, 18)}
          </div>
        </Group>
      </Card>
    </NodeViewWrapper>
  );
}

function IntegrationCardView(props: any) {
  const { editor, getPos, node } = props;
  const { url, provider } = node.attrs;
  const safeUrl = isCloudStorageProvider(provider) ? storageLinkReferenceUrl(url,provider) : isHttpUrl(url) ? url : "";
  const { t } = useTranslation();

  const unfurl = useUnfurl(safeUrl, props.storageAccess, provider);
  const [connecting, setConnecting] = useState(false);

  const needsConnection =
    unfurl.state === "needsConnection" ? unfurl.needsConnection : null;

  const selectForEditing = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!editor.isEditable || event.metaKey || event.ctrlKey) return;

      const target = event.target as Element;
      if (
        target.closest(
          "button, [role='button'], [data-integration-action='open']",
        )
      ) {
        return;
      }

      const pos = getPos();
      if (typeof pos !== "number") return;

      event.preventDefault();
      event.stopPropagation();
      editor
        .chain()
        .focus(undefined, { scrollIntoView: false })
        .setNodeSelection(pos)
        .run();
    },
    [editor, getPos],
  );

  const handleConnect = useCallback(
    async (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!needsConnection) return;

      setConnecting(true);
      try {
        const result = await getOAuthAuthorizeUrl({
          integrationId: needsConnection.integrationId,
          returnPath: window.location.pathname,
        });
        window.location.href = result.authorizationUrl;
      } catch (error) {
        setConnecting(false);
        notifications.show({
          message:
            error?.["response"]?.data?.message ||
            t("Failed to start OAuth connection"),
          color: "red",
        });
      }
    },
    [needsConnection, t],
  );

  if (needsConnection) {
    return (
      <NodeViewWrapper data-drag-handle="" onClickCapture={selectForEditing}>
        <Card
          className={classes.card}
          withBorder
          padding="sm"
          radius="sm"
          component="a"
          href={safeUrl}
          target="_blank"
          rel="noopener"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <Group gap="sm" wrap="nowrap">
            <div style={{ flexShrink: 0 }}>
              {getIntegrationIcon(provider, 28)}
            </div>

            <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
              <Text size="sm" fw={600} truncate>
                {needsConnection.title}
              </Text>
              {needsConnection.description && (
                <Text size="xs" c="dimmed" lineClamp={1}>
                  {needsConnection.description}
                </Text>
              )}
            </Stack>

            <Button
              size="xs"
              variant="filled"
              color="dark"
              loading={connecting}
              onClick={handleConnect}
              style={{ flexShrink: 0 }}
            >
              {t("Connect to {{name}} to preview", {
                name: needsConnection.integrationName,
              })}
            </Button>
          </Group>
        </Card>
      </NodeViewWrapper>
    );
  }

  if (unfurl.state === "loading") {
    return (
      <NodeViewWrapper data-drag-handle="" onClickCapture={selectForEditing}>
        <Card className={classes.card} withBorder padding="sm" radius="sm">
          <Group gap="sm">
            <Skeleton circle height={24} />
            <Stack gap={4} style={{ flex: 1 }}>
              <Skeleton height={14} width="60%" />
              <Skeleton height={10} width="80%" />
            </Stack>
          </Group>
        </Card>
      </NodeViewWrapper>
    );
  }

  if (unfurl.state !== "loaded") {
    // Without unfurl data, describe the link from its url.
    const described = describeIntegrationLink(safeUrl);
    if (described) {
      return (
        <NodeViewWrapper data-drag-handle="" onClickCapture={selectForEditing}>
          <Card
            className={classes.card}
            withBorder
            padding="sm"
            radius="sm"
            component="a"
            href={safeUrl}
            target="_blank"
            rel="noopener"
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <Group gap="sm" wrap="nowrap">
              <div style={{ flexShrink: 0 }}>
                {getIntegrationIcon(provider, 28)}
              </div>
              <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                <Text size="sm" fw={600} truncate>
                  {described.title}
                </Text>
                {described.description && (
                  <Text size="xs" c="dimmed" lineClamp={1}>
                    {described.description}
                  </Text>
                )}
              </Stack>
            </Group>
          </Card>
        </NodeViewWrapper>
      );
    }
    return (
      <NodeViewWrapper data-drag-handle="" onClickCapture={selectForEditing}>
        <Card className={classes.card} withBorder padding="sm" radius="sm">
          {safeUrl ? (
            <Anchor href={safeUrl} target="_blank" rel="noopener" size="sm">
              {safeUrl}
            </Anchor>
          ) : (
            <Text size="sm">{url}</Text>
          )}
        </Card>
      </NodeViewWrapper>
    );
  }

  const unfurlData = unfurl.data;

  // A message unfurl without metadata.type is identified by metadata.ts.
  const slackMeta = provider === "slack" ? unfurlData.metadata : null;
  if (
    slackMeta?.type === "message" ||
    (slackMeta && !slackMeta.type && slackMeta.ts)
  ) {
    return (
      <SlackMessageCard
        url={safeUrl}
        unfurlData={unfurlData}
        onSelect={selectForEditing}
      />
    );
  }

  if (provider === "jira" && unfurlData.metadata?.issueKey) {
    return (
      <JiraIssueCard
        url={safeUrl}
        unfurlData={unfurlData}
        onSelect={selectForEditing}
      />
    );
  }

  if (provider === "figma") {
    return (
      <FigmaFileCard
        url={safeUrl}
        unfurlData={unfurlData}
        onSelect={selectForEditing}
      />
    );
  }

  if (provider === "microsoft_365" || isCloudStorageProvider(provider)) {
    return (
      <StorageFileCard
        provider={provider}
        url={isCloudStorageProvider(provider) ? sanitizeCloudStorageUrl(unfurlData.url,provider) || safeUrl : safeUrl}
        unfurlData={unfurlData}
        onSelect={selectForEditing}
        onEmbed={
          editor.isEditable
            ? () => {
                const pos = getPos();
                if (typeof pos !== "number") return;
                if (isCloudStorageProvider(provider)) void convertStorageCard(editor,pos);
                else void convertCardToMicrosoftEmbed(editor, pos);
              }
            : undefined
        }
      />
    );
  }

  return (
    <NodeViewWrapper data-drag-handle="" onClickCapture={selectForEditing}>
      <Card
        className={classes.card}
        withBorder
        padding="sm"
        radius="sm"
        component="a"
        href={safeUrl}
        target="_blank"
        rel="noopener"
        style={{ textDecoration: "none", color: "inherit" }}
      >
        <Group gap="sm" wrap="nowrap">
          {unfurlData.authorAvatarUrl ? (
            <Avatar
              src={unfurlData.authorAvatarUrl}
              size={28}
              radius="xl"
              style={{ flexShrink: 0 }}
            />
          ) : (
            <div style={{ flexShrink: 0 }}>
              {getIntegrationIcon(provider, 28)}
            </div>
          )}

          <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
            <Group gap="xs" wrap="nowrap">
              <Text size="sm" fw={600} truncate>
                {unfurlData.title}
              </Text>
              {unfurlData.status && (
                <Badge
                  size="xs"
                  variant="light"
                  color={toBadgeColor(unfurlData.statusColor)}
                  c={badgeTextColor(toBadgeColor(unfurlData.statusColor))}
                  style={{ flexShrink: 0 }}
                >
                  {unfurlData.status}
                </Badge>
              )}
            </Group>

            {unfurlData.description && (
              <Text size="xs" c="dimmed" lineClamp={1}>
                {unfurlData.description}
              </Text>
            )}
          </Stack>

          {provider && (
            <div style={{ flexShrink: 0, alignSelf: "center" }}>
              {getIntegrationIcon(provider, 18)}
            </div>
          )}
        </Group>
      </Card>
    </NodeViewWrapper>
  );
}

export default withStorageLinkAccess(IntegrationCardView);
