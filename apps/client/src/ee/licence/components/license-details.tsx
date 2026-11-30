import { Badge, Table, Text } from "@mantine/core";
import { useLicenseInfo } from "@/ee/licence/queries/license-query.ts";
import { getEditionName, isLicenseExpired } from "@/ee/licence/license.utils.ts";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { formatLocalized, useDateFnsLocale } from "@/lib/date-locale.ts";

export default function LicenseDetails() {
  const { data: license, isError } = useLicenseInfo();
  const [workspace] = useAtom(workspaceAtom);
  const locale = useDateFnsLocale();

  if (!license) {
    return null;
  }
  if (isError) {
    return null;
  }

  return (
    <Table.ScrollContainer minWidth={500} py="md">
      <Table
        variant="vertical"
        verticalSpacing="sm"
        layout="fixed"
        withTableBorder
      >
        <Table.Caption>
          Renew or manage your license at{" "}
          <a
            href="https://customers.docmost.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            customers.docmost.com
          </a>
          , or contact <a href="mailto:sales@docmost.com">sales@docmost.com</a>.
        </Table.Caption>
        <Table.Tbody>
          <Table.Tr>
            <Table.Th w={160}>Edition</Table.Th>
            <Table.Td>
              {getEditionName(license.licenseType)}{" "}
              {license.trial && <Badge color="green">Trial</Badge>}
            </Table.Td>
          </Table.Tr>

          <Table.Tr>
            <Table.Th>Licensed to</Table.Th>
            <Table.Td>{license.customerName}</Table.Td>
          </Table.Tr>

          <Table.Tr>
            <Table.Th>Seat count</Table.Th>
            <Table.Td>
              {license.seatCount} ({workspace?.memberCount} used)
            </Table.Td>
          </Table.Tr>

          <Table.Tr>
            <Table.Th>Issued at</Table.Th>
            <Table.Td>
              {formatLocalized(license.issuedAt, "dd MMMM, yyyy", "PPP", locale)}
            </Table.Td>
          </Table.Tr>

          <Table.Tr>
            <Table.Th>Expires at</Table.Th>
            <Table.Td>
              {formatLocalized(license.expiresAt, "dd MMMM, yyyy", "PPP", locale)}
            </Table.Td>
          </Table.Tr>
          <Table.Tr>
            <Table.Th>License ID</Table.Th>
            <Table.Td>{license.id}</Table.Td>
          </Table.Tr>
          <Table.Tr>
            <Table.Th>Status</Table.Th>
            <Table.Td>
              {isLicenseExpired(license) ? (
                <Badge color="red" variant="light">
                  Expired
                </Badge>
              ) : license.seatLimitExceeded ? (
                <>
                  <Badge color="red" variant="light">
                    Over seat limit
                  </Badge>
                  <Text size="sm" c="dimmed" mt={4}>
                    Paid features are off because more members are active than
                    your Starter license allows. Deactivate members to turn them
                    back on.
                  </Text>
                </>
              ) : (
                <Badge color="blue" variant="light">
                  Valid
                </Badge>
              )}
            </Table.Td>
          </Table.Tr>
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
