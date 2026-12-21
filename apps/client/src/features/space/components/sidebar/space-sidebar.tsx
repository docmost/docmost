import {
  ActionIcon,
  Group,
  Menu,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconArrowDown,
  IconDots,
  IconEye,
  IconEyeOff,
  IconFileExport,
  IconHome,
  IconPlus,
  IconSearch,
  IconSettings,
  IconTemplate,
  IconTrash,
  IconChartLine,
} from "@tabler/icons-react";
import {
  useSpaceWatchStatusQuery,
  useWatchSpaceMutation,
  useUnwatchSpaceMutation,
} from "@/features/space/queries/space-watcher-query.ts";
import classes from "./space-sidebar.module.css";
import React from "react";
import { useAtom } from "jotai";
import { useMutation } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import { userAtom } from "@/features/user/atoms/current-user-atom";
import { updateUser } from "@/features/user/services/user-service";
import type { PageTreeSort } from "@/features/user/types/user.types";
import { useTreeMutation } from "@/features/page/tree/hooks/use-tree-mutation.ts";
import { Link, useLocation, useParams } from "react-router-dom";
import clsx from "clsx";
import { useDisclosure } from "@mantine/hooks";
import SpaceSettingsModal from "@/features/space/components/settings-modal.tsx";
import { useGetSpaceBySlugQuery } from "@/features/space/queries/space-query.ts";
import { getSpaceUrl, isBetaPublicSpaces } from "@/lib/config.ts";
import SpaceTree from "@/features/page/tree/components/space-tree.tsx";
import { useSpaceAbility } from "@/features/space/permissions/use-space-ability.ts";
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from "@/features/space/permissions/permissions.type.ts";
import PageImportModal from "@/features/page/components/page-import-modal.tsx";
import { useTranslation } from "react-i18next";
import { SwitchSpace } from "./switch-space";
import { PageTreeSortMenu } from "./page-tree-sort-menu";
import ExportModal from "@/components/common/export-modal";
import {
  useFavoriteIds,
  useAddFavoriteMutation,
  useRemoveFavoriteMutation,
} from "@/features/favorite/queries/favorite-query";
import { FavoriteIcon } from "@/features/favorite/components/favorite-icon";
import { mobileSidebarAtom } from "@/components/layouts/global/hooks/atoms/sidebar-atom.ts";
import { useToggleSidebar } from "@/components/layouts/global/hooks/hooks/use-toggle-sidebar.ts";
import { searchSpotlight } from "@/features/search/constants";
const TemplatePickerModal = React.lazy(
  () => import("@/ee/template/components/template-picker-modal"),
);
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useAnalyticsDisabled } from "@/ee/analytics/hooks/use-analytics-disabled";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { Feature } from "@/ee/features";
import { useExportDisabled } from "@/ee/security/hooks/use-export-disabled.ts";
import { ErrorBoundary } from "react-error-boundary";

export function SpaceSidebar() {
  const { t } = useTranslation();
  const location = useLocation();
  const [opened, { open: openSettings, close: closeSettings }] =
    useDisclosure(false);
  const [mobileSidebarOpened] = useAtom(mobileSidebarAtom);
  const toggleMobileSidebar = useToggleSidebar(mobileSidebarAtom);

  const { spaceSlug } = useParams();
  const { data: space } = useGetSpaceBySlugQuery(spaceSlug);
  const workspaceAnalyticsDisabled = useAnalyticsDisabled();

  const spaceRules = space?.membership?.permissions;
  const spaceAbility = useSpaceAbility(spaceRules);
  const canManagePages = spaceAbility.can(
    SpaceCaslAction.Manage,
    SpaceCaslSubject.Page,
  );
  const { handleCreate } = useTreeMutation(space?.id ?? "");
  const [user, setUser] = useAtom(userAtom);
  const sortMutation = useMutation({
    scope: { id: "page-tree-sort" },
    mutationFn: (pageTreeSort: PageTreeSort) => updateUser({ pageTreeSort }),
    onSuccess: (updated) => setUser(updated),
    onError: () => {
      notifications.show({
        message: t("Failed to update setting"),
        color: "red",
      });
    },
  });
  const sortBy = sortMutation.isPending
    ? sortMutation.variables
    : user?.settings?.preferences?.pageTreeSort ?? "tree";

  if (!space) {
    return <></>;
  }

  function handleCreatePage(event: React.MouseEvent<HTMLElement>) {
    // Let the new page's title take focus, not this control.
    event.currentTarget.blur();
    handleCreate(null);
  }

  return (
    <>
      <div className={classes.navbar}>
        <div
          className={classes.section}
          style={{
            border: "none",
            marginTop: 2,
            marginBottom: 3,
          }}
        >
          <Group
            gap={4}
            wrap="nowrap"
            justify="space-between"
            style={{ width: "100%" }}
          >
            <SwitchSpace
              spaceName={space?.name}
              spaceSlug={space?.slug}
              spaceIcon={space?.logo}
              isPublished={isBetaPublicSpaces() && space?.isPublished}
              isArchived={!!space?.archivedAt}
            />
          </Group>
        </div>

        <div className={classes.section}>
          <div className={classes.menuItems}>
            <UnstyledButton
              component={Link}
              to={getSpaceUrl(spaceSlug)}
              className={clsx(
                classes.menu,
                location.pathname.toLowerCase() === getSpaceUrl(spaceSlug)
                  ? classes.activeButton
                  : "",
              )}
            >
              <div className={classes.menuItemInner}>
                <IconHome
                  size={18}
                  className={classes.menuItemIcon}
                  stroke={2}
                />
                <span>{space.homePage ? t("Home") : t("Overview")}</span>
              </div>
            </UnstyledButton>

            <UnstyledButton
              className={classes.menu}
              onClick={searchSpotlight.open}
            >
              <div className={classes.menuItemInner}>
                <IconSearch
                  size={18}
                  className={classes.menuItemIcon}
                  stroke={2}
                />
                <span>{t("Search")}</span>
              </div>
            </UnstyledButton>

            <UnstyledButton className={classes.menu} onClick={openSettings}>
              <div className={classes.menuItemInner}>
                <IconSettings
                  size={18}
                  className={classes.menuItemIcon}
                  stroke={2}
                />
                <span>{t("Space settings")}</span>
              </div>
            </UnstyledButton>

            {canManagePages && (
              <UnstyledButton
                className={classes.menu}
                onClick={(event) => {
                  handleCreatePage(event);
                  if (mobileSidebarOpened) {
                    toggleMobileSidebar();
                  }
                }}
              >
                <div className={classes.menuItemInner}>
                  <IconPlus
                    size={18}
                    className={classes.menuItemIcon}
                    stroke={2}
                  />
                  <span>{t("New page")}</span>
                </div>
              </UnstyledButton>
            )}
          </div>
        </div>

        <div className={clsx(classes.section, classes.sectionPages)}>
          <Group
            className={classes.pagesHeader}
            justify="space-between"
            wrap="nowrap"
          >
            <Group gap={6} wrap="nowrap">
              <Text size="xs" fw={500} c="dimmed">
                {t("Pages")}
              </Text>
              <PageTreeSortMenu
                value={sortBy}
                onChange={sortMutation.mutate}
                canReorder={canManagePages}
              />
            </Group>

            <Group gap="xs" wrap="nowrap">
              <SpaceMenu
                spaceId={space.id}
                analyticsDisabled={
                  workspaceAnalyticsDisabled ||
                  space.settings?.analytics?.disabled === true
                }
                canManagePages={canManagePages}
                canManageSettings={spaceAbility.can(
                  SpaceCaslAction.Manage,
                  SpaceCaslSubject.Settings,
                )}
                onSpaceSettings={openSettings}
              />

              {canManagePages && (
                <Tooltip label={t("Create page")} withArrow position="right">
                  <ActionIcon
                    variant="default"
                    size={18}
                    radius={4}
                    onClick={handleCreatePage}
                    aria-label={t("Create page")}
                  >
                    <IconPlus />
                  </ActionIcon>
                </Tooltip>
              )}
            </Group>
          </Group>

          <div className={classes.pages}>
            <SpaceTree
              spaceId={space.id}
              sortBy={sortBy}
              readOnly={!canManagePages}
            />
          </div>
        </div>
      </div>

      <SpaceSettingsModal
        opened={opened}
        onClose={closeSettings}
        spaceId={space?.slug}
      />
    </>
  );
}

interface SpaceMenuProps {
  spaceId: string;
  analyticsDisabled: boolean;
  canManagePages: boolean;
  canManageSettings: boolean;
  onSpaceSettings: () => void;
}
function SpaceMenu({
  spaceId,
  analyticsDisabled,
  canManagePages,
  canManageSettings,
  onSpaceSettings,
}: SpaceMenuProps) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const [importOpened, { open: openImportModal, close: closeImportModal }] =
    useDisclosure(false);
  const [exportOpened, { open: openExportModal, close: closeExportModal }] =
    useDisclosure(false);
  const [
    templatePickerOpened,
    { open: openTemplatePicker, close: closeTemplatePicker },
  ] = useDisclosure(false);
  const hasTemplates = useHasFeature(Feature.TEMPLATES);
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const upgradeLabel = useUpgradeLabel();
  const { exportDisabled, exportDisabledLabel } = useExportDisabled(spaceSlug);

  const { data: watchStatus } = useSpaceWatchStatusQuery(spaceId);
  const watchMutation = useWatchSpaceMutation();
  const unwatchMutation = useUnwatchSpaceMutation();
  const isWatching = watchStatus?.watching ?? false;

  const favoriteIds = useFavoriteIds("space");
  const addFavoriteMutation = useAddFavoriteMutation();
  const removeFavoriteMutation = useRemoveFavoriteMutation();
  const isFavorited = favoriteIds.has(spaceId);

  const handleToggleFavorite = () => {
    const params = { type: "space" as const, spaceId };
    if (isFavorited) {
      removeFavoriteMutation.mutate(params);
    } else {
      addFavoriteMutation.mutate(params);
    }
  };

  const handleToggleWatch = () => {
    if (isWatching) {
      unwatchMutation.mutate(spaceId);
    } else {
      watchMutation.mutate(spaceId);
    }
  };

  return (
    <>
      <Menu width={200} shadow="md" withArrow>
        <Menu.Target>
          <Tooltip label={t("Space menu")} withArrow position="top">
            <ActionIcon
              variant="default"
              size={18}
              radius={4}
              aria-label={t("Space menu")}
            >
              <IconDots />
            </ActionIcon>
          </Tooltip>
        </Menu.Target>

        <Menu.Dropdown>
          <Menu.Item
            onClick={handleToggleFavorite}
            leftSection={<FavoriteIcon favorited={isFavorited} />}
          >
            {isFavorited ? t("Remove from favorites") : t("Add to favorites")}
          </Menu.Item>

          <Menu.Item
            onClick={handleToggleWatch}
            leftSection={
              isWatching ? <IconEyeOff size={16} /> : <IconEye size={16} />
            }
          >
            {isWatching ? t("Stop watching space") : t("Watch space")}
          </Menu.Item>

          {canManagePages && (
            <>
              <Menu.Divider />
              <Tooltip
                label={upgradeLabel}
                disabled={hasTemplates}
                position="right"
                withArrow
              >
                <Menu.Item
                  onClick={hasTemplates ? openTemplatePicker : undefined}
                  leftSection={<IconTemplate size={16} />}
                  data-disabled={!hasTemplates || undefined}
                  aria-disabled={!hasTemplates || undefined}
                >
                  {t("Templates")}
                </Menu.Item>
              </Tooltip>
            </>
          )}

          {canManagePages && (
            <>
              <Menu.Divider />

              <Menu.Item
                onClick={openImportModal}
                leftSection={<IconArrowDown size={16} />}
              >
                {t("Import pages")}
              </Menu.Item>

              <Tooltip
                label={exportDisabledLabel}
                disabled={!exportDisabled}
                position="right"
                withArrow
              >
                <Menu.Item
                  onClick={exportDisabled ? undefined : openExportModal}
                  leftSection={<IconFileExport size={16} />}
                  data-disabled={exportDisabled || undefined}
                  aria-disabled={exportDisabled || undefined}
                >
                  {t("Export space")}
                </Menu.Item>
              </Tooltip>

              <Menu.Divider />

              <Menu.Item
                onClick={onSpaceSettings}
                leftSection={<IconSettings size={16} />}
              >
                {t("Space settings")}
              </Menu.Item>

              {canManageSettings && !analyticsDisabled && (
                <Tooltip
                  label={upgradeLabel}
                  disabled={hasAnalytics}
                  position="right"
                  withArrow
                >
                  <Menu.Item
                    component={Link}
                    to={`/s/${spaceSlug}/analytics`}
                    onClick={hasAnalytics ? undefined : (e) => e.preventDefault()}
                    leftSection={<IconChartLine size={16} />}
                    data-disabled={!hasAnalytics || undefined}
                    aria-disabled={!hasAnalytics || undefined}
                  >
                    {t("Analytics")}
                  </Menu.Item>
                </Tooltip>
              )}

              <Menu.Item
                component={Link}
                to={`/s/${spaceSlug}/trash`}
                leftSection={<IconTrash size={16} />}
              >
                {t("Trash")}
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>

      {canManagePages && (
        <>
          <PageImportModal
            spaceId={spaceId}
            open={importOpened}
            onClose={closeImportModal}
          />

          <ExportModal
            type="space"
            id={spaceId}
            open={exportOpened}
            onClose={closeExportModal}
          />
        </>
      )}

      {hasTemplates && templatePickerOpened && (
        <ErrorBoundary fallbackRender={() => null}>
          <React.Suspense fallback={null}>
            <TemplatePickerModal
              opened={templatePickerOpened}
              onClose={closeTemplatePicker}
              initialSpaceId={spaceId}
            />
          </React.Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
