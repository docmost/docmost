import WorkspaceInviteModal from "@/features/workspace/components/members/components/workspace-invite-modal";
import { Box, Group, SegmentedControl, Space, Text } from "@mantine/core";
import WorkspaceMembersTable from "@/features/workspace/components/members/components/workspace-members-table";
import SettingsTitle from "@/components/settings/settings-title.tsx";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import WorkspaceInvitesTable from "@/features/workspace/components/members/components/workspace-invites-table.tsx";
import useUserRole from "@/hooks/use-user-role.tsx";
import { useTranslation } from "react-i18next";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import { useWorkspaceInvitationsQuery } from "@/features/workspace/queries/workspace-query.ts";

// The segmented control's count, at the Docmost 12px; the text stays "(n)".
const segmentCount = (count: number | string | undefined) => (
  <Box component="span" fz="var(--docmost-segmented-count-size)" lh={1}>
    {`(${count})`}
  </Box>
);

export default function WorkspaceMembers() {
  const { t } = useTranslation();
  const [segmentValue, setSegmentValue] = useState("members");
  const [workspace] = useAtom(workspaceAtom);
  const { data: invitations } = useWorkspaceInvitationsQuery({ limit: 100 });
  const pendingCount = invitations?.meta?.hasNextPage
    ? `${invitations.items.length}+`
    : invitations?.items.length;
  const [searchParams] = useSearchParams();
  const { isAdmin } = useUserRole();
  const navigate = useNavigate();

  useEffect(() => {
    const currentTab = searchParams.get("tab");
    if (currentTab === "invites") {
      setSegmentValue(currentTab);
    }
  }, [searchParams.get("tab")]);

  const handleSegmentChange = (value: string) => {
    setSegmentValue(value);
    if (value === "invites") {
      navigate(`?tab=${value}`);
    } else {
      navigate("");
    }
  };

  return (
    <>
      <DocumentTitle title={t("Members")} />
      <SettingsTitle title={t("Members")} />

      {/* <WorkspaceInviteSection /> */}
      {/* <Divider my="lg" /> */}

      <Group justify="space-between">
        <SegmentedControl
          value={segmentValue}
          onChange={handleSegmentChange}
          data={[
            {
              label: (
                <>
                  {t("Members")} {segmentCount(workspace?.memberCount)}
                </>
              ),
              value: "members",
            },
            {
              label:
                pendingCount === undefined ? (
                  t("Pending")
                ) : (
                  <>
                    {t("Pending")} {segmentCount(pendingCount)}
                  </>
                ),
              value: "invites",
            },
          ]}
          withItemsBorders={false}
        />

        {isAdmin && <WorkspaceInviteModal />}
      </Group>

      <Space h="lg" />

      {segmentValue === "invites" ? (
        <WorkspaceInvitesTable />
      ) : (
        <WorkspaceMembersTable />
      )}
    </>
  );
}
