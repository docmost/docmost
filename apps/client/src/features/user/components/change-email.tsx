import {
  Modal,
  TextInput,
  Button,
  Text,
  PasswordInput,
} from "@mantine/core";
import { z } from "zod/v4";
import { useState } from "react";
import { useAtom } from "jotai";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { useDisclosure } from "@mantine/hooks";
import * as React from "react";
import { useForm } from "@mantine/form";
import { zod4Resolver } from "mantine-form-zod-resolver";
import { useTranslation } from "react-i18next";
import { ModalFooter } from "@/components/ui/modal-footer";
import { SettingsRow } from "@/components/ui/settings-row";

export default function ChangeEmail() {
  const { t } = useTranslation();
  const [currentUser] = useAtom(currentUserAtom);
  const [opened, { open, close }] = useDisclosure(false);

  return (
    <>
      <SettingsRow label={t("Email")} description={currentUser?.user.email}>
        {/*
        <Button onClick={open} variant="default" style={{ whiteSpace: "nowrap" }}>
          {t("Change email")}
        </Button>
        */}
      </SettingsRow>

      <Modal
        opened={opened}
        onClose={close}
        title={t("Change email")}
        centered
        closeButtonProps={{ "aria-label": t("Close") }}
      >
        <Text mb="md">
          {t(
            "To change your email, you have to enter your password and new email.",
          )}
        </Text>
        <ChangeEmailForm />
      </Modal>
    </>
  );
}

const formSchema = z.object({
  email: z.email({ error: "New email is required" }),
  password: z
    .string({ error: "your current password is required" })
    .min(8),
});

type FormValues = z.infer<typeof formSchema>;

function ChangeEmailForm() {
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<FormValues>({
    validate: zod4Resolver(formSchema),
    initialValues: {
      password: "",
      email: "",
    },
  });

  function handleSubmit(data: FormValues) {
    setIsLoading(true);
  }

  return (
    <form onSubmit={form.onSubmit(handleSubmit)}>
      <PasswordInput
        label={t("Password")}
        placeholder={t("Enter your password")}
        variant="filled"
        mb="md"
        visibilityToggleButtonProps={{
          "aria-label": t("Toggle password visibility"),
          "aria-hidden": false,
          tabIndex: 0,
        }}
        {...form.getInputProps("password")}
      />

      <TextInput
        id="email"
        label={t("Email")}
        description={t("Enter your new preferred email")}
        placeholder={t("New email")}
        variant="filled"
        mb="md"
        {...form.getInputProps("email")}
      />

      <ModalFooter>
        <Button type="submit" disabled={isLoading} loading={isLoading}>
          {t("Change email")}
        </Button>
      </ModalFooter>
    </form>
  );
}
