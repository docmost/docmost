import { isAxiosError } from "axios";
import { useEffect, useId, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import {
  Button,
  MantineThemeProvider,
  Portal,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import {
  IconChevronDown,
  IconChevronRight,
  IconPlaylistAdd,
  IconPlus,
} from "@tabler/icons-react";
import { generateJitteredKeyBetween } from "fractional-indexing-jittered";
import { announce } from "@atlaskit/pragmatic-drag-and-drop-live-region";
import type { Edge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { useTranslation } from "react-i18next";
import { atom, useAtomValue, useSetAtom } from "jotai";
import clsx from "clsx";
import { userAtom } from "@/features/user/atoms/current-user-atom";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { PagePropertyDialog } from "./page-property-dialog";
import type { PropertyDrafts } from "./page-property-input";
import { PagePropertyRow } from "./page-property-row";
import { PrintedPageProperties } from "./printed-page-properties";
import { PagePropertyValue } from "./page-property-value";
import { hasPagePropertyValue } from "./page-property-value.utils";
import { usePageProperties } from "./page-property-query";
import type { CustomPageProperty, PageProperty } from "./page-property.types";
import { pagePropertyName } from "./page-property-descriptor";
import classes from "./page-properties.module.css";

type PanelProps = {
  pageId: string;
  editable: boolean;
};

type AddPagePropertyAction = { pageId: string; open: () => void };
const addPagePropertyActionAtom = atom(null as AddPagePropertyAction | null);

type AddPagePropertyButtonProps = {
  pageId: string;
  className?: string;
};

export function AddPagePropertyButton({
  pageId,
  className,
}: AddPagePropertyButtonProps) {
  const { t } = useTranslation();
  const action = useAtomValue(addPagePropertyActionAtom);
  if (!action || action.pageId !== pageId) return null;

  return (
    <Button
      variant="subtle"
      color="gray"
      c="dimmed"
      size="compact-sm"
      fw={500}
      className={className}
      leftSection={<IconPlaylistAdd size={16} stroke={1.75} />}
      aria-haspopup="dialog"
      onClick={action.open}
    >
      {t("Add property")}
    </Button>
  );
}

export function PagePropertiesPanel(props: PanelProps) {
  const user = useAtomValue(userAtom);
  const enabled = useHasFeature(Feature.PAGE_PROPERTIES);
  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);
  const portalTheme = useMemo(
    () => ({
      components: {
        Portal: { defaultProps: () => ({ target: portalTarget }) },
      },
    }),
    [portalTarget],
  );
  if (!enabled || !user?.id) return null;
  return (
    <>
      {/* Menus, dialogs and their nested pickers render outside the panel. */}
      <Portal>
        <div className="print-hide" ref={setPortalTarget} />
      </Portal>
      {portalTarget && (
        <MantineThemeProvider theme={portalTheme}>
          <Properties
            key={`${user.id}/${props.pageId}`}
            {...props}
            userId={user.id}
          />
        </MantineThemeProvider>
      )}
    </>
  );
}

function BrowserPrintProperties({
  properties,
}: {
  properties: PageProperty[];
}) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    // The browser snapshots the DOM as soon as beforeprint listeners return.
    const show = () => flushSync(() => setPrinting(true));
    const hide = () => setPrinting(false);
    window.addEventListener("beforeprint", show);
    window.addEventListener("afterprint", hide);
    return () => {
      window.removeEventListener("beforeprint", show);
      window.removeEventListener("afterprint", hide);
    };
  }, []);
  return printing ? <PrintedPageProperties properties={properties} /> : null;
}

function Properties({
  pageId,
  editable: pageEditable,
  userId,
}: PanelProps & { userId: string }) {
  const { t } = useTranslation();
  const { query, properties, mutation } = usePageProperties(pageId, userId);
  const [collapsed, setCollapsed] = useLocalStorage({
    key: `page-properties-collapsed:${userId}`,
    defaultValue: false,
    getInitialValueInEffect: false,
  });
  const [dialog, setDialog] = useState<PageProperty | "create" | null>(null);
  const setAddPropertyAction = useSetAtom(addPagePropertyActionAtom);
  const loaded = !query.isError && query.isFetchedAfterMount && !!query.data;
  // This map lives only as long as this user and page. A reset must hide
  // the editor immediately without losing a draft on an unrelated event.
  const [drafts] = useState<PropertyDrafts>(() => new Map());
  const denied =
    !pageEditable ||
    query.data?.permissions.canEdit === false ||
    (isAxiosError(query.error) &&
      [401, 403, 404].includes(query.error.response?.status));
  const editable = loaded && pageEditable && query.data.permissions.canEdit;
  useEffect(() => {
    if (denied) {
      drafts.clear();
      setDialog(null);
    }
  }, [denied, drafts]);
  const showTitleAction = editable && loaded && properties.length === 0;
  useEffect(() => {
    if (!showTitleAction) return;
    const action = { pageId, open: () => setDialog("create") };
    setAddPropertyAction(action);
    return () =>
      setAddPropertyAction((current) => (current === action ? null : current));
  }, [showTitleAction, pageId, setAddPropertyAction]);

  const rowsId = useId();
  const className = clsx("print-hide", classes.panel);
  const move = async (sourceId: string, targetId: string, edge: Edge) => {
    if (sourceId === targetId) return;
    const sourceIndex = properties.findIndex(({ id }) => id === sourceId);
    const rest = properties.filter(({ id }) => id !== sourceId);
    const targetIndex = rest.findIndex(({ id }) => id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const index = targetIndex + (edge === "bottom" ? 1 : 0);
    if (index === sourceIndex) return;
    let lower = rest[index - 1]?.position ?? null;
    const upper = rest[index]?.position ?? null;
    if (upper && lower === upper) {
      // Make room between tied fields without changing their relative order.
      let start = index - 1;
      while (rest[start - 1]?.position === upper) start--;
      lower = rest[start - 1]?.position ?? null;
      for (const field of rest.slice(start, index)) {
        lower = generateJitteredKeyBetween(lower, upper);
        try {
          await mutation.mutateAsync({
            action: "reorder",
            propertyId: field.id,
            position: lower,
            expectedSchemaVersion: field.schemaVersion,
          });
        } catch {
          return; // The mutation refreshes the list and reports the conflict.
        }
      }
    }
    const position = generateJitteredKeyBetween(lower, upper);
    mutation.mutate(
      {
        action: "reorder",
        propertyId: sourceId,
        position,
        expectedSchemaVersion: properties[sourceIndex].schemaVersion,
      },
      {
        onSuccess: () =>
          announce(
            t("Moved {{name}} to position {{position}}", {
              name: pagePropertyName(properties[sourceIndex], t),
              position: index + 1,
            }),
          ),
      },
    );
  };

  const valued = collapsed ? properties.filter(hasPagePropertyValue) : [];
  const Chevron = collapsed ? IconChevronRight : IconChevronDown;
  return (
    <>
      {loaded && query.data.properties.length > 0 && (
        <BrowserPrintProperties properties={query.data.properties} />
      )}
      {query.isError && (
        <div className={className}>
          <button
            className={classes.textButton}
            onClick={() => query.refetch()}
            type="button"
          >
            {t("Could not load properties. Try again")}
          </button>
        </div>
      )}
      {loaded && properties.length > 0 && (
        <section className={className} aria-label={t("Properties")}>
          <div className={classes.content}>
            <div className={classes.heading}>
              <button
                type="button"
                aria-expanded={!collapsed}
                aria-controls={rowsId}
                className={classes.disclosure}
                onClick={() => setCollapsed(!collapsed)}
              >
                <Chevron size={14} aria-hidden />
                <span>{t("Properties")}</span>
                <span className={classes.count}>{properties.length}</span>
              </button>
              {valued.length > 0 && (
                <div className={classes.preview}>
                  {valued.slice(0, 3).map((p) => (
                    <div
                      className={classes.previewItem}
                      key={p.id}
                      title={pagePropertyName(p, t)}
                    >
                      <PagePropertyValue property={p} compact />
                    </div>
                  ))}
                  {valued.length > 3 && (
                    <span className={classes.more}>
                      {t("+{{count}} more", { count: valued.length - 3 })}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div id={rowsId} hidden={collapsed}>
              {!collapsed && (
                <dl className={classes.rows}>
                  {properties.map((property, index) => (
                    <PagePropertyRow
                      key={property.id}
                      property={property}
                      editable={editable}
                      drafts={drafts}
                      first={index === 0}
                      last={index === properties.length - 1}
                      onEdit={() => setDialog(property)}
                      onChange={(edit) =>
                        mutation
                          .mutateAsync({ action: "values/update", ...edit })
                          .then(
                            (result) =>
                              Array.isArray(result)
                                ? result.find((p) => p.id === property.id)
                                : undefined,
                            () => undefined,
                          )
                      }
                      onSaveChoices={(typeOptions, expectedSchemaVersion) =>
                        mutation.mutateAsync({
                          action: "update",
                          propertyId: property.id,
                          typeOptions,
                          expectedSchemaVersion,
                          expectedValue: property.value,
                        }) as Promise<CustomPageProperty>
                      }
                      onReorder={move}
                      onMove={(offset) => {
                        const target = properties[index + offset];
                        if (target)
                          move(
                            property.id,
                            target.id,
                            offset === -1 ? "top" : "bottom",
                          );
                      }}
                    />
                  ))}
                </dl>
              )}
              {editable && (
                <button
                  type="button"
                  className={classes.textButton}
                  aria-haspopup="dialog"
                  onClick={() => setDialog("create")}
                >
                  <IconPlus size={15} aria-hidden />
                  {t("Add property")}
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      {!denied && dialog && (
        <PagePropertyDialog
          suspended={!editable}
          pageId={pageId}
          properties={properties}
          property={dialog === "create" ? undefined : dialog}
          onClose={() => setDialog(null)}
          saving={
            mutation.isPending &&
            ["create", "update", "delete"].includes(mutation.variables?.action)
          }
          onSave={(change, onSuccess) => mutation.mutate(change, { onSuccess })}
        />
      )}
    </>
  );
}
