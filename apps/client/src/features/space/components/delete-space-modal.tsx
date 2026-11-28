import { Button, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useAtomValue } from "jotai";
import { useDeleteSpaceMutation } from "../queries/space-query";
import { ISpace } from "../types/space.types";
import { useNavigate } from "react-router-dom";
import APP_ROUTE from "@/lib/app-route";
import { useTranslation } from "react-i18next";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";

interface DeleteSpaceModalProps {
  space: ISpace;
}

export default function DeleteSpaceModal({ space }: DeleteSpaceModalProps) {
  const { t } = useTranslation();
  const workspace = useAtomValue(workspaceAtom);
  const retentionDays = workspace?.trashRetentionDays ?? 30;
  const deleteSpaceMutation = useDeleteSpaceMutation();
  const navigate = useNavigate();

  const handleDelete = async () => {
    try {
      await deleteSpaceMutation.mutateAsync({ id: space.id, slug: space.slug });
      navigate(APP_ROUTE.HOME);
    } catch (error) {
      console.error("Failed to delete space", error);
    }
  };

  const openConfirm = () =>
    modals.openConfirmModal({
      title: t("Move this space to trash?"),
      children: (
        <Text size="sm">
          {t("Spaces in trash are permanently deleted after {{count}} days.", {
            count: retentionDays,
          })}
        </Text>
      ),
      centered: true,
      labels: { confirm: t("Move to trash"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: handleDelete,
    });

  return (
    <Button onClick={openConfirm} variant="light" color="red">
      {t("Delete")}
    </Button>
  );
}
