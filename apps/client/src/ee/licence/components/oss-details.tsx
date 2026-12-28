import {
  Button,
  Card,
  Group,
  List,
  SimpleGrid,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { IconCheck, IconExternalLink } from "@tabler/icons-react";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";
import { isBetaBaseForms } from "@/lib/config";

const paidFeatures: {
  name: string;
  enterpriseOnly?: boolean;
  contactSales?: boolean;
}[] = [
  { name: "AI Integration (Chat, Search & Assistant)" },
  { name: "MCP Support" },
  { name: "SSO (SAML, OIDC, LDAP)" },
  { name: "Multi-factor Authentication (2FA)" },
  { name: "Page-level Permissions" },
  { name: "API Keys" },
  { name: "Advanced Search Engine Support" },
  { name: "Full-text Search in Attachments (PDF, DOCX)" },
  { name: "Confluence, PDF & DOCX Import" },
  { name: "Bases, Kanban & Calendar" },
  { name: "Timeline View" },
  ...(isBetaBaseForms() ? [{ name: "Forms" }] : []),
  { name: "Page Properties" },
  { name: "Page & Space Analytics" },
  { name: "Templates" },
  { name: "Personal Spaces" },
  { name: "Announcements" },
  { name: "Disable Public Sharing" },
  { name: "Jira & GitLab Integrations" },
  { name: "SCIM Provisioning", enterpriseOnly: true },
  { name: "Page Verification & Approval Workflow", enterpriseOnly: true },
  { name: "Audit Logs & SIEM", enterpriseOnly: true },
  { name: "Security, Export & Retention Controls", enterpriseOnly: true },
  { name: "Workspace Analytics", enterpriseOnly: true },
  { name: "SharePoint & Azure DevOps Integrations", enterpriseOnly: true },
  { name: "Box & Dropbox Integrations", enterpriseOnly: true },
  { name: "Read Confirmation*", enterpriseOnly: true },
  {
    name: "Advanced Confluence Migration",
    enterpriseOnly: true,
    contactSales: true,
  },
];

const portalUrl = (campaign: string) =>
  `https://customers.docmost.com/?utm_source=docmost-app&utm_medium=license-page&utm_campaign=${campaign}`;

const freeLicenses: {
  title: string;
  description: string;
  action: string;
  campaign: string;
}[] = [
  {
    title: "Starter",
    description: "All Business features, free for up to 2 members.",
    action: "Get free license",
    campaign: "starter-license",
  },
  {
    title: "Free trial",
    description: "Try Business or Enterprise with your whole team.",
    action: "Start free trial",
    campaign: "trial-license",
  },
];

export default function OssDetails() {
  return (
    <Stack gap="lg" mt="xl">
      <Stack gap="sm">
        <Title order={2} size="h5" fw={500}>
          Get a free license
        </Title>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          {freeLicenses.map((license) => (
            <Card key={license.title} withBorder radius="md" p="md">
              <Text fw={500}>{license.title}</Text>
              <Text size="sm" c="dimmed" mt={4} mb="md">
                {license.description}
              </Text>
              <Button
                component="a"
                href={portalUrl(license.campaign)}
                target="_blank"
                rel="noopener noreferrer"
                variant="light"
                mt="auto"
                rightSection={<IconExternalLink size={16} />}
                style={{ alignSelf: "flex-start" }}
              >
                {license.action}
              </Button>
            </Card>
          ))}
        </SimpleGrid>
        <Text size="sm" c="dimmed">
          Purchase and manage license keys at{" "}
          <a
            href={portalUrl("manage-license")}
            target="_blank"
            rel="noopener noreferrer"
          >
            customers.docmost.com
          </a>
          .
        </Text>
      </Stack>

      <Table.ScrollContainer minWidth={500} py="md">
        <Table variant="vertical" layout="fixed">
          <Table.Tbody>
            <Table.Tr>
              <Table.Th w={160}>Edition</Table.Th>
              <Table.Td>
                <Group wrap="nowrap">
                  Open Source
                  <div>
                    <ThemeIcon
                      color="green"
                      variant="light"
                      size={24}
                      radius="xl"
                    >
                      <IconCheck size={16} />
                    </ThemeIcon>
                  </div>
                </Group>
              </Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <Stack gap="md">
        <Text fw={500}>Upgrade to Business or Enterprise to unlock:</Text>

        <List
          size="sm"
          icon={
            <ThemeIcon size={20} color={"gray"} radius="xl">
              <IconCheck size={14} />
            </ThemeIcon>
          }
          style={{ columns: "2 16rem", columnGap: "var(--mantine-spacing-xl)" }}
          styles={{ item: { breakInside: "avoid", paddingBlock: 2 } }}
        >
          {paidFeatures.map((feature) => (
            <List.Item key={feature.name}>
              {feature.name}
              {feature.enterpriseOnly && (
                <UpgradeBadge label="Enterprise" ml="xs" />
              )}
              {feature.contactSales && (
                <>
                  {" "}
                  <Text span inherit style={{ whiteSpace: "nowrap" }}>
                    (Contact sales)
                  </Text>
                </>
              )}
            </List.Item>
          ))}
        </List>

        <Text size="sm" c="dimmed">
          Compare editions at{" "}
          <a
            href="https://docmost.com/pricing"
            target="_blank"
            rel="noopener noreferrer"
          >
            docmost.com/pricing
          </a>
          , or contact <a href="mailto:sales@docmost.com">sales@docmost.com</a>.
        </Text>
      </Stack>
    </Stack>
  );
}
