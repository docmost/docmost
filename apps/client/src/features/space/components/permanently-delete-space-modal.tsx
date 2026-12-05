import { Button, Divider, Group, Modal, Text, TextInput } from "@mantine/core";
import { useField } from "@mantine/form";
import { Trans, useTranslation } from "react-i18next";
import { usePermanentlyDeleteSpaceMutation } from "@/features/space/queries/space-query.ts";
import { ISpace } from "@/features/space/types/space.types.ts";

interface PermanentlyDeleteSpaceModalProps {
  space: ISpace;
  opened: boolean;
  onClose: () => void;
}

export default function PermanentlyDeleteSpaceModal({
  space,
  opened,
  onClose,
}: PermanentlyDeleteSpaceModalProps) {
  const { t } = useTranslation();
  const deleteSpaceMutation = usePermanentlyDeleteSpaceMutation();

  const confirmNameField = useField({
    initialValue: "",
    validateOnChange: true,
    validate: (value) =>
      value.trim().toLowerCase() === space.name.trim().toLowerCase()
        ? null
        : t("Names do not match"),
  });

  const handleDelete = async () => {
    if (
      confirmNameField.getValue().trim().toLowerCase() !==
      space.name.trim().toLowerCase()
    ) {
      confirmNameField.validate();
      return;
    }

    try {
      await deleteSpaceMutation.mutateAsync(space.id);
      onClose();
    } catch {
      // the mutation already shows the error
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Are you sure you want to delete this space?")}
    >
      <Divider size="xs" mb="xs" />
      <Text>
        {t(
          "All pages, comments, attachments and permissions in this space will be deleted irreversibly.",
        )}
      </Text>
      <Text mt="sm">
        <Trans
          defaults="Type the space name <b>{{spaceName}}</b> to confirm your action."
          values={{ spaceName: space.name }}
          components={{ b: <Text span fw={500} /> }}
        />
      </Text>
      <TextInput
        aria-label={t("Confirm space name")}
        {...confirmNameField.getInputProps()}
        variant="filled"
        placeholder={t("Confirm space name")}
        py="sm"
        data-autofocus
      />
      <Group justify="flex-end" mt="md">
        <Button onClick={onClose} variant="default">
          {t("Cancel")}
        </Button>
        <Button
          onClick={handleDelete}
          color="red"
          loading={deleteSpaceMutation.isPending}
        >
          {t("Confirm")}
        </Button>
      </Group>
    </Modal>
  );
}
