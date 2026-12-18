import { useAtom } from "jotai";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { useEffect, useState } from "react";
import { Button, Group, Text, TextInput } from "@mantine/core";
import { CopyButton } from "@/components/common/copy-button";
import { useTranslation } from "react-i18next";

export default function WorkspaceInviteSection() {
  const { t } = useTranslation();
  const [currentUser] = useAtom(currentUserAtom);
  const [inviteLink, setInviteLink] = useState<string>("");

  /*
  useEffect(() => {
    setInviteLink(
      `${window.location.origin}/invite/${currentUser.workspace.inviteCode}`,
    );
  }, [currentUser.workspace.inviteCode]);
*/
  return (
    <>
      <div>
        <Text fw={500} mb="sm">
          {t("Invite link")}
        </Text>
        <Text c="dimmed" mb="sm">
          {t("Anyone with this link can join this workspace.")}
        </Text>
      </div>

      <Group>
        <div style={{ flex: 1 }}>
          <TextInput
            variant="filled"
            value={inviteLink}
            readOnly
            aria-label={t("Invite link")}
          />
        </div>
        <CopyButton value={inviteLink}>
          {({ copied, copy }) => (
            <Button color={copied ? "teal" : ""} onClick={copy}>
              {copied ? t("Copied") : t("Copy")}
            </Button>
          )}
        </CopyButton>
      </Group>
    </>
  );
}
