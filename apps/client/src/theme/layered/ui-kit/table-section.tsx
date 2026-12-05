import { Badge, Group, Table, Text } from "@mantine/core";
import type { MantineColor } from "@mantine/core";
import { KitGroup, KitSection } from "./kit-primitives";

interface SpaceRow {
  key: string;
  name: string;
  caption: string;
  updated: string;
  pages: number;
  status: { label: string; color: MantineColor };
  hovered?: boolean;
  selected?: boolean;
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
    hovered: true,
  },
  {
    key: "design",
    name: "Design",
    caption: "Selected look, background only",
    updated: "Nov 20, 2026",
    pages: 131,
    status: { label: "In review", color: "orange" },
    selected: true,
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

export function TableSection() {
  return (
    <KitSection id="tables" title="Tables" step="Rollout step 9">
      <KitGroup
        title="List table"
        description="The common list setup: highlightOnHover, verticalSpacing sm, in a ScrollContainer that scrolls below 560px."
      >
        <Table.ScrollContainer minWidth={560}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Space</Table.Th>
                <Table.Th>Last updated</Table.Th>
                <Table.Th>Pages</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {ROWS.map((row) => (
                <Table.Tr
                  key={row.key}
                  data-ly-force={row.hovered ? "hover" : undefined}
                  bg={row.selected ? "var(--mantine-primary-color-light)" : undefined}
                >
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {row.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {row.caption}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{row.updated}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{row.pages.toLocaleString("en-US")}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={row.status.color}>
                      {row.status.label}
                    </Badge>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </KitGroup>

      <KitGroup
        title="Bordered details table"
        description="License details today: variant vertical, withTableBorder, fixed layout."
      >
        <Table.ScrollContainer minWidth={500}>
          <Table variant="vertical" verticalSpacing="sm" layout="fixed" withTableBorder>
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
