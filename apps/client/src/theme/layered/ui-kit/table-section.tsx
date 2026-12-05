import { Anchor, Badge, Group, rem, Table, Text } from "@mantine/core";
import type { MantineColor } from "@mantine/core";
import NoTableResults from "@/components/common/no-table-results";
import rowClasses from "@/components/ui/clickable-table-row.module.css";
import { StatusPill } from "@/components/ui/status-pill";
import { toStatusPillColor } from "@/components/ui/status-pill.utils";
import { KitGroup, KitSection } from "./kit-primitives";
import type { ForcedState } from "./kit-primitives";
import classes from "./ui-kit.module.css";

interface SpaceRow {
  key: string;
  name: string;
  caption: string;
  updated: string;
  pages: number;
  status: { label: string; color: MantineColor };
  force?: ForcedState;
}

const ROWS: SpaceRow[] = [
  {
    key: "engineering",
    name: "Engineering",
    caption: "Specs, runbooks and RFCs",
    updated: "Dec 1, 2026",
    pages: 248,
    status: { label: "Active", color: "green" },
  },
  {
    key: "marketing",
    name: "Marketing",
    caption: "Hover, forced",
    updated: "Nov 28, 2026",
    pages: 96,
    status: { label: "Active", color: "green" },
    force: "hover",
  },
  {
    key: "support",
    name: "Support",
    caption: "Help center drafts",
    updated: "Oct 2, 2026",
    pages: 1204,
    status: { label: "Archived", color: "gray" },
  },
  {
    key: "legal",
    name: "Legal",
    caption: "Policies and contracts",
    updated: "Sep 15, 2026",
    pages: 37,
    status: { label: "Restricted", color: "red" },
  },
];

const LINK_ROWS: SpaceRow[] = [
  { ...ROWS[0], caption: "Rest" },
  { ...ROWS[2], caption: "Hover, forced", force: "hover" },
  { ...ROWS[3], caption: "Keyboard focus on the title, forced", force: "focus" },
];

function SpaceTableHead() {
  return (
    <Table.Thead>
      <Table.Tr>
        <Table.Th>Space</Table.Th>
        <Table.Th>Last updated</Table.Th>
        <Table.Th>Pages</Table.Th>
        <Table.Th>Status</Table.Th>
      </Table.Tr>
    </Table.Thead>
  );
}

// A status as feature tables show it: a status pill, or the red Badge for statuses without a Layered color.
function StatusCell({ label, color }: { label: string; color: MantineColor }) {
  const pillColor = toStatusPillColor(color);
  if (!pillColor) {
    return (
      <Badge variant="light" color={color}>
        {label}
      </Badge>
    );
  }
  return <StatusPill color={pillColor}>{label}</StatusPill>;
}

// The cells after the first: a date, a number and a status, as feature tables map them.
function SpaceCells({ row }: { row: SpaceRow }) {
  return (
    <>
      <Table.Td>
        <Text size="sm" c="var(--ly-text-secondary)" style={{ whiteSpace: "nowrap" }}>
          {row.updated}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text size="sm" c="var(--ly-text-secondary)">
          {row.pages.toLocaleString("en-US")}
        </Text>
      </Table.Td>
      <Table.Td>
        <StatusCell {...row.status} />
      </Table.Td>
    </>
  );
}

function SpaceTable({ rows }: { rows: SpaceRow[] }) {
  return (
    <Table.ScrollContainer minWidth={560}>
      <Table>
        <SpaceTableHead />
        <Table.Tbody>
          {rows.map((row) => (
            <Table.Tr key={row.key} data-ly-force={row.force}>
              <Table.Td>
                <Text size="sm" fw={500}>
                  {row.name}
                </Text>
                <Text size="xs" c="dimmed">
                  {row.caption}
                </Text>
              </Table.Td>
              <SpaceCells row={row} />
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

export function TableSection() {
  return (
    <KitSection id="tables" title="Tables" step="Rollout step 9">
      <KitGroup
        title="List table"
        description="Theme defaults: row hover and lines, no outer border, tabular numerals, 12px cells with 20px outer edges. Title sm / 500 with an xs dimmed caption; dates and numbers sm dimmed, since the brief's 13px has no Mantine size."
      >
        <SpaceTable rows={ROWS} />
      </KitGroup>

      <KitGroup
        title="Rows with a linked title"
        description="Recent changes, favorites, groups and members: only the title is a link and takes Tab; the row tints while it holds focus."
      >
        <Table.ScrollContainer minWidth={560}>
          <Table>
            <SpaceTableHead />
            <Table.Tbody>
              {LINK_ROWS.map((row) => (
                <Table.Tr key={row.key} className={rowClasses.row} data-ly-force={row.force}>
                  <Table.Td>
                    <Anchor
                      href="#tables"
                      size="sm"
                      fw={500}
                      underline="never"
                      className={rowClasses.link}
                      style={{ color: "var(--mantine-color-text)" }}
                    >
                      {row.name}
                    </Anchor>
                    <Text size="xs" c="dimmed">
                      {row.caption}
                    </Text>
                  </Table.Td>
                  <SpaceCells row={row} />
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </KitGroup>

      <KitGroup title="Empty state" description="NoTableResults, the shared empty row.">
        <Table.ScrollContainer minWidth={560}>
          <Table>
            <SpaceTableHead />
            <Table.Tbody>
              <NoTableResults colSpan={4} />
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </KitGroup>

      <KitGroup
        title="Narrow screen"
        description="A 360px frame: the table keeps its columns and scrolls sideways below its minWidth."
      >
        <figure className={classes.frame}>
          <div className={classes.frameBody} style={{ width: rem(360) }}>
            <SpaceTable rows={ROWS.slice(0, 2)} />
          </div>
          <figcaption className={classes.caption}>360px wide, minWidth 560</figcaption>
        </figure>
      </KitGroup>

      <KitGroup
        title="Details table"
        description="License details: variant vertical with fixed layout, no outer border. The row headers take the header type and background."
      >
        <Table.ScrollContainer minWidth={500}>
          <Table variant="vertical" layout="fixed">
            <Table.Tbody>
              <Table.Tr>
                <Table.Th w={160}>Edition</Table.Th>
                <Table.Td>
                  <Group gap="xs">
                    Business
                    <Badge color="green">Trial</Badge>
                  </Group>
                </Table.Td>
              </Table.Tr>
              <Table.Tr>
                <Table.Th>Licensed to</Table.Th>
                <Table.Td>Example Inc.</Table.Td>
              </Table.Tr>
              <Table.Tr>
                <Table.Th>Seat count</Table.Th>
                <Table.Td>
                  <Group gap="xs">
                    25
                    <Badge color="red" variant="light">
                      Over limit
                    </Badge>
                  </Group>
                </Table.Td>
              </Table.Tr>
              <Table.Tr>
                <Table.Th>Issued at</Table.Th>
                <Table.Td>Dec 1, 2026</Table.Td>
              </Table.Tr>
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </KitGroup>
    </KitSection>
  );
}
