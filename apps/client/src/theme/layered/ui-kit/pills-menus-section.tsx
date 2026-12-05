import type { ReactNode } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Menu,
  Paper,
  Popover,
  SegmentedControl,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import type { BadgeVariant, MantineColor, MantineSize, TooltipProps } from "@mantine/core";
import {
  IconArrowRight,
  IconCopy,
  IconDots,
  IconDownload,
  IconLink,
  IconStar,
  IconTrash,
} from "@tabler/icons-react";
import { StatusPill } from "@/components/ui/status-pill";
import { Tag } from "@/components/ui/tag";
import type { LyStatusColor } from "../tokens";
import { KitGroup, KitMatrix, KitSection, OverlayFrame, StateGrid } from "./kit-primitives";
import { INLINE_FLOATING } from "./kit-utils";
import classes from "./ui-kit.module.css";

// Every status color, each with a status it could name.
const STATUS_PILLS: { color: LyStatusColor; label: string }[] = [
  { color: "neutral", label: "Disabled" },
  { color: "blue", label: "Active" },
  { color: "violet", label: "In review" },
  { color: "orange", label: "Deactivated" },
  { color: "green", label: "Healthy" },
  { color: "yellow", label: "Pending" },
];

// Colors the app passes to Badge, each with a label it could carry.
const BADGE_COLORS: { color: MantineColor; label: string }[] = [
  { color: "gray", label: "Draft" },
  { color: "blue", label: "New" },
  { color: "green", label: "Active" },
  { color: "red", label: "Expired" },
  { color: "orange", label: "In review" },
  { color: "violet", label: "Beta" },
  { color: "yellow", label: "Pending" },
];

const BADGE_VARIANTS: { variant: BadgeVariant; label: string }[] = [
  { variant: "light", label: "light (most badges)" },
  { variant: "filled", label: "filled (no variant prop)" },
  { variant: "outline", label: "outline, not used today" },
  { variant: "dot", label: "dot, not used today" },
];

const BADGE_SIZES: { size: MantineSize; label: string }[] = [
  { size: "xs", label: "xs" },
  { size: "sm", label: "sm" },
  { size: "md", label: "md (default)" },
];

const ICON = { size: 16, "aria-hidden": true } as const;

function MenuDemo() {
  return (
    <Menu opened shadow="md" width={220} position="bottom-start" trapFocus={false} returnFocus={false} {...INLINE_FLOATING}>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label="Page actions">
          <IconDots {...ICON} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Page</Menu.Label>
        <Menu.Item leftSection={<IconLink {...ICON} />}>Copy link</Menu.Item>
        <Menu.Item leftSection={<IconCopy {...ICON} />} data-ly-force="hover">
          Duplicate
        </Menu.Item>
        <Menu.Item leftSection={<IconStar {...ICON} />} data-ly-force="focus">
          Add to favorites
        </Menu.Item>
        <Menu.Sub opened width={180} middlewares={{ flip: false, shift: false }} hideDetached={false}>
          <Menu.Sub.Target>
            <Menu.Sub.Item leftSection={<IconArrowRight {...ICON} />}>Move to</Menu.Sub.Item>
          </Menu.Sub.Target>
          <Menu.Sub.Dropdown>
            <Menu.Label>Spaces</Menu.Label>
            <Menu.Item>Engineering</Menu.Item>
            <Menu.Item>Design</Menu.Item>
          </Menu.Sub.Dropdown>
        </Menu.Sub>
        <Menu.Item leftSection={<IconDownload {...ICON} />} disabled>
          Export
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" leftSection={<IconTrash {...ICON} />}>
          Move to trash
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function PopoverDemo() {
  return (
    <Popover opened width={280} position="bottom-start" withArrow shadow="md" {...INLINE_FLOATING}>
      <Popover.Target>
        <Button variant="default" size="xs">
          Share
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" fw={500}>
          Share to web
        </Text>
        <Text size="xs" c="dimmed" mb="xs">
          People with the link can view this page.
        </Text>
        <TextInput
          size="xs"
          variant="filled"
          readOnly
          defaultValue="https://example.com/share/k3x9"
          aria-label="Public link"
        />
      </Popover.Dropdown>
    </Popover>
  );
}

const copyLinkButton = (
  <ActionIcon variant="subtle" color="gray" aria-label="Copy link">
    <IconLink {...ICON} />
  </ActionIcon>
);

const exportButton = (
  <ActionIcon variant="subtle" color="gray" aria-label="Export">
    <IconDownload {...ICON} />
  </ActionIcon>
);

const TOOLTIPS: { caption: string; label: string; target: ReactNode; props?: Partial<TooltipProps> }[] = [
  { caption: "Tooltip, default", label: "Copy link", target: copyLinkButton },
  {
    caption: "withArrow, about a third of tooltips",
    label: "Copy link",
    target: copyLinkButton,
    props: { withArrow: true },
  },
  {
    caption: "withArrow, multiline, w 220",
    label: "Export is turned off for this workspace.",
    target: exportButton,
    props: { withArrow: true, multiline: true, w: 220 },
  },
];

const surfaceBody = (
  <>
    <Text size="sm" fw={500}>
      Quarterly review
    </Text>
    <Text size="xs" c="dimmed">
      Updated Dec 1, 2026
    </Text>
  </>
);

const SEGMENT_SIZES: { size: MantineSize; label: string }[] = [
  { size: "sm", label: "sm (default)" },
  { size: "xs", label: "xs (most controls)" },
];

const segmentedControl = (size: MantineSize) => (
  <SegmentedControl size={size} data={["Month", "Week", "Day"]} defaultValue="Week" aria-label="Calendar layout" />
);

const TABS_SAMPLES: { caption: string; color?: MantineColor; fw?: number; tabs: string[] }[] = [
  {
    caption: "color dark, fw 500: settings pages; Members is forced hover",
    color: "dark",
    fw: 500,
    tabs: ["Settings", "Members", "Security"],
  },
  { caption: "Primary color: access dialogs; Groups is forced hover", tabs: ["Spaces", "Groups", "Pages"] },
];

export function PillsMenusSection() {
  return (
    <KitSection id="pills-menus" title="Pills, menus and cards" step="Rollout step 10">
      <KitGroup
        title="Status pills and tags"
        description="An item's state is a status pill with a dot; a label on an item is a tag. Both always carry text."
      >
        <StateGrid
          cells={[
            ...STATUS_PILLS.map(({ color, label }) => ({
              label: `StatusPill ${color}`,
              node: <StatusPill color={color}>{label}</StatusPill>,
            })),
            { label: "Tag neutral", node: <Tag>Archived</Tag> },
            { label: "Tag internal", node: <Tag variant="internal">Internal</Tag> },
          ]}
        />
      </KitGroup>

      <KitGroup title="Badges" description="Every other badge keeps today's look and carries a text label.">
        <KitMatrix
          label="Badge variants by color"
          rowHeader="Variant"
          columns={BADGE_COLORS.map(({ color }) => ({ label: color }))}
          rows={BADGE_VARIANTS.map(({ variant, label }) => ({
            key: variant,
            label,
            cells: BADGE_COLORS.map(({ color, label: text }) => (
              <Badge variant={variant} color={color}>
                {text}
              </Badge>
            )),
          }))}
        />
        <StateGrid
          cells={BADGE_SIZES.map(({ size, label }) => ({
            label: `Size ${label}`,
            node: (
              <Badge variant="light" color="blue" size={size}>
                New
              </Badge>
            ),
          }))}
        />
      </KitGroup>

      <KitGroup title="Menu, popover and tooltip" description="Rendered inline and held open.">
        <div className={classes.frames}>
          <OverlayFrame
            label="Menu: label, 16px icons, hover on Duplicate, keyboard focus on Add to favorites, open submenu, disabled Export, divider, destructive item"
            height={340}
            width={460}
          >
            <MenuDemo />
          </OverlayFrame>
          <OverlayFrame label="Popover: withArrow, shadow md" height={200} width={320}>
            <PopoverDemo />
          </OverlayFrame>
          {TOOLTIPS.map(({ caption, label, target, props }) => (
            <OverlayFrame key={caption} label={caption} height={140} width={260}>
              <div className={classes.tooltipStage}>
                <Tooltip label={label} opened {...INLINE_FLOATING} {...props}>
                  {target}
                </Tooltip>
              </div>
            </OverlayFrame>
          ))}
        </div>
      </KitGroup>

      <KitGroup title="Paper and card">
        <StateGrid
          cells={[
            { label: "Paper, default", node: <Paper p="md" className={classes.surface}>{surfaceBody}</Paper> },
            {
              label: "Paper withBorder, radius md (most Papers)",
              node: (
                <Paper withBorder radius="md" p="md" className={classes.surface}>
                  {surfaceBody}
                </Paper>
              ),
            },
            ...(["xs", "sm", "md"] as const).map((shadow) => ({
              label: `Paper shadow ${shadow}`,
              node: (
                <Paper shadow={shadow} p="md" className={classes.surface}>
                  {surfaceBody}
                </Paper>
              ),
            })),
            {
              label: "Card withBorder",
              node: (
                <Card withBorder className={classes.surface}>
                  {surfaceBody}
                </Card>
              ),
            },
          ]}
        />
      </KitGroup>

      <KitGroup title="Segmented control">
        <KitMatrix
          label="SegmentedControl by state"
          rowHeader="Size"
          columns={[{ label: "Week selected" }, { label: "Hover (forced on every item)", force: "hover" }]}
          rows={SEGMENT_SIZES.map(({ size, label }) => ({
            key: size,
            label,
            cells: [segmentedControl(size), segmentedControl(size)],
          }))}
        />
      </KitGroup>

      <KitGroup title="Tabs" description="Default variant, first tab active.">
        <StateGrid
          cells={TABS_SAMPLES.map(({ caption, color, fw, tabs }) => ({
            label: caption,
            node: (
              <Tabs color={color} defaultValue={tabs[0]}>
                <Tabs.List>
                  {tabs.map((tab, index) => (
                    <Tabs.Tab key={tab} value={tab} fw={fw} data-ly-force={index === 1 ? "hover" : undefined}>
                      {tab}
                    </Tabs.Tab>
                  ))}
                </Tabs.List>
                {tabs.map((tab) => (
                  <Tabs.Panel key={tab} value={tab} pt="sm">
                    <Text size="sm" c="dimmed">
                      {tab} panel
                    </Text>
                  </Tabs.Panel>
                ))}
              </Tabs>
            ),
          }))}
        />
      </KitGroup>
    </KitSection>
  );
}
