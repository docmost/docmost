import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Divider,
  Group,
  Modal,
  PasswordInput,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { useQueryClient } from "@tanstack/react-query";
import { ModalFooter } from "@/components/ui/modal-footer";
import { ModalTitle } from "@/components/ui/modal-title";
import { SettingsDependents } from "@/components/ui/settings-row";
import {
  startConfluenceImport,
  testConfluenceConnection,
} from "@/ee/confluence-import/services/confluence-import-service";
import type {
  ConfluenceAuthType,
  ConfluenceCredentials,
  ConfluenceEdition,
} from "@/ee/confluence-import/types/confluence-import.types";
import { confluenceImportsQueryKey } from "@/ee/confluence-import/queries/confluence-import-queries";
import ConfluenceSpacePicker from "./confluence-space-picker";

type CredentialsFormValues = {
  edition: ConfluenceEdition;
  authType: ConfluenceAuthType;
  siteUrl: string;
  email: string;
  token: string;
  username: string;
  password: string;
};

type Props = {
  opened: boolean;
  onClose: () => void;
};

export default function ConfluenceImportModal({ opened, onClose }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const connectionCheck = useRef<AbortController | null>(null);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [importAll, setImportAll] = useState(true);
  const [pageHistoryAvailable, setPageHistoryAvailable] = useState(false);
  const [emailsHidden, setEmailsHidden] = useState(false);
  const [includePageHistory, setIncludePageHistory] = useState(false);
  const [includeBlueprints, setIncludeBlueprints] = useState(false);
  const [includeBlogPosts, setIncludeBlogPosts] = useState(false);

  const form = useForm<CredentialsFormValues>({
    initialValues: {
      edition: "server",
      authType: "pat",
      siteUrl: "",
      email: "",
      token: "",
      username: "",
      password: "",
    },
    validate: {
      siteUrl: (value) =>
        !value?.trim()
          ? t("Site URL is required")
          : !/^https?:\/\//i.test(value.trim())
            ? t("Site URL must start with http:// or https://")
            : null,
      email: (value, values) =>
        values.edition === "cloud" && !value?.trim()
          ? t("Email is required")
          : null,
      token: (value, values) =>
        (values.authType === "cloud_token" || values.authType === "pat") &&
        !value?.trim()
          ? t("API token is required")
          : null,
      username: (value, values) =>
        values.authType === "basic" && !value?.trim()
          ? t("Username is required")
          : null,
      password: (value, values) =>
        values.authType === "basic" && !value?.trim()
          ? t("Password is required")
          : null,
    },
  });

  useEffect(() => {
    if (!opened) {
      setActive(0);
      setError(null);
      setSelectedKeys([]);
      setImportAll(true);
      setLoading(false);
      form.reset();
    }
    return () => {
      connectionCheck.current?.abort();
      connectionCheck.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const credentials: ConfluenceCredentials = useMemo(() => {
    const values = form.values;
    return {
      siteUrl: values.siteUrl.trim().replace(/\/+$/, ""),
      authType: values.authType,
      email: values.email?.trim() || undefined,
      ...(values.authType === "basic"
        ? { username: values.username.trim(), password: values.password }
        : { token: values.token.trim() }),
    };
  }, [form.values]);

  const handleEditionChange = (edition: ConfluenceEdition) => {
    form.setFieldValue("edition", edition);
    if (edition === "cloud") {
      form.setFieldValue("authType", "cloud_token");
    } else if (form.values.authType === "cloud_token") {
      form.setFieldValue("authType", "pat");
    }
  };

  const handleNextFromCredentials = async () => {
    if ((await form.validate()).hasErrors) return;
    connectionCheck.current?.abort();
    const check = new AbortController();
    connectionCheck.current = check;
    setLoading(true);
    setError(null);
    try {
      const test = await testConfluenceConnection(credentials, check.signal);
      if (check.signal.aborted) return;
      if (!test.success) {
        setError(test.error || t("Connection failed"));
        return;
      }
      setSelectedKeys([]);
      setImportAll(true);
      setPageHistoryAvailable(test.pageHistoryAvailable === true);
      setEmailsHidden(test.emailsHidden === true);
      setIncludePageHistory(false);
      setIncludeBlueprints(false);
      setIncludeBlogPosts(false);
      setActive(1);
    } catch (err: any) {
      if (check.signal.aborted) return;
      const timedOut =
        err?.code === "ECONNABORTED" ||
        err?.code === "ETIMEDOUT" ||
        err?.response?.status === 408;
      setError(
        timedOut
          ? t("The connection test timed out after 30 seconds.")
          : err?.response?.data?.message ||
              err?.message ||
              t("Unexpected error"),
      );
    } finally {
      if (!check.signal.aborted) {
        connectionCheck.current = null;
        setLoading(false);
      }
    }
  };

  const toggleSpace = (key: string, checked: boolean) => {
    setSelectedKeys((prev) =>
      checked
        ? Array.from(new Set([...prev, key]))
        : prev.filter((k) => k !== key),
    );
  };

  const handleStartImport = async () => {
    const spaceKeys = importAll ? [] : selectedKeys;
    if (!importAll && spaceKeys.length === 0) {
      setError(t("Select at least one space to import"));
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await startConfluenceImport({
        ...credentials,
        spaceKeys,
        includeBlueprints,
        ...(includeBlogPosts && { includeBlogPosts: true }),
        ...(includePageHistory && { pageHistoryMode: "full" }),
      });
      if (!result.success || !result.fileTaskId) {
        setError(result.error || t("Failed to start import"));
        setLoading(false);
        return;
      }

      await queryClient.invalidateQueries({
        queryKey: confluenceImportsQueryKey,
      });

      notifications.show({ message: t("Confluence import started") });

      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || err?.message || t("Unexpected error"),
      );
      setLoading(false);
    }
  };

  const isCloud = form.values.edition === "cloud";
  const visibilityToggleButtonProps = {
    "aria-label":
      form.values.authType === "basic"
        ? t("Toggle password visibility")
        : t("Toggle token visibility"),
    "aria-hidden": false,
    tabIndex: 0,
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <ModalTitle
          caption={
            active === 0
              ? t("Step 1 of 2 · Connect to your site")
              : t("Step 2 of 2 · Choose what to import")
          }
        >
          {t("Import from Confluence")}
        </ModalTitle>
      }
      size={540}
      centered
      closeButtonProps={{ "aria-label": t("Close") }}
      closeOnClickOutside={!loading}
      closeOnEscape={!loading}
    >
      {active === 0 && (
        <Stack gap="md">
          <SegmentedControl<ConfluenceEdition>
            aria-label={t("Confluence edition")}
            value={form.values.edition}
            onChange={handleEditionChange}
            data={[
              { value: "server", label: t("Data Center / Server") },
              { value: "cloud", label: t("Cloud") },
            ]}
            fullWidth
          />
          <TextInput
            label={t("Site URL")}
            placeholder={
              isCloud
                ? "https://your-site.atlassian.net/wiki"
                : "https://confluence.example.com"
            }
            required
            data-autofocus
            {...form.getInputProps("siteUrl")}
          />

          {!isCloud && (
            <Select
              label={t("Authentication method")}
              data={[
                { value: "pat", label: t("Personal access token") },
                { value: "basic", label: t("Username and password") },
              ]}
              allowDeselect={false}
              {...form.getInputProps("authType")}
            />
          )}

          {isCloud && (
            <TextInput
              label={t("Email")}
              placeholder="you@company.com"
              required
              {...form.getInputProps("email")}
            />
          )}

          {form.values.authType === "basic" ? (
            <>
              <TextInput
                label={t("Username")}
                required
                {...form.getInputProps("username")}
              />
              <PasswordInput
                label={t("Password")}
                required
                visibilityToggleButtonProps={visibilityToggleButtonProps}
                {...form.getInputProps("password")}
              />
            </>
          ) : (
            <PasswordInput
              label={isCloud ? t("API token") : t("Access token")}
              description={
                isCloud && (
                  <Anchor
                    href="https://id.atlassian.com/manage-profile/security/api-tokens"
                    target="_blank"
                    rel="noopener noreferrer"
                    inherit
                  >
                    {t("Create an API token")}
                  </Anchor>
                )
              }
              required
              visibilityToggleButtonProps={visibilityToggleButtonProps}
              {...form.getInputProps("token")}
            />
          )}

          {!isCloud && (
            <TextInput
              label={t("Email (optional)")}
              placeholder="you@company.com"
              {...form.getInputProps("email")}
            />
          )}
        </Stack>
      )}

      {active === 1 && (
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {t(
              "The selected spaces are imported with their pages, attachments, comments, labels, users, groups, permissions, and custom templates.",
            )}
          </Text>

          {emailsHidden && (
            <Alert color="yellow" icon={<IconAlertCircle size={18} />}>
              {t(
                "Confluence hides user emails from this account, so users will be imported as placeholder accounts. Add the account to the confluence-administrators group to match users by email.",
              )}
            </Alert>
          )}

          <Checkbox
            label={t("Import all spaces")}
            checked={importAll}
            onChange={(e) => setImportAll(e.currentTarget.checked)}
          />

          {!importAll && opened && (
            <SettingsDependents>
              <ConfluenceSpacePicker
                credentials={credentials}
                selectedKeys={selectedKeys}
                onToggle={toggleSpace}
              />
            </SettingsDependents>
          )}

          <Divider />

          <Checkbox
            label={t("Import blog posts as pages")}
            checked={includeBlogPosts}
            onChange={(e) => setIncludeBlogPosts(e.currentTarget.checked)}
          />

          <Checkbox
            label={t("Import Confluence blueprints")}
            description={t(
              "Add the full catalog to the Confluence Blueprints space.",
            )}
            checked={includeBlueprints}
            onChange={(e) => setIncludeBlueprints(e.currentTarget.checked)}
          />

          {pageHistoryAvailable && (
            <Stack gap="xs">
              <Checkbox
                label={t("Import page history (experimental)")}
                checked={includePageHistory}
                onChange={(e) => setIncludePageHistory(e.currentTarget.checked)}
              />
              {includePageHistory && (
                <Alert color="yellow" icon={<IconAlertCircle size={18} />}>
                  {t(
                    "Once the pages are imported, Docmost imports their history on a best-effort basis.",
                  )}
                </Alert>
              )}
            </Stack>
          )}
        </Stack>
      )}

      {error && (
        <Alert mt="md" color="red" icon={<IconAlertCircle size={18} />}>
          {error}
        </Alert>
      )}

      <ModalFooter
        leftSection={
          active === 1 &&
          !importAll && (
            <Text size="sm" c="dimmed" aria-live="polite">
              {t("{{count}} selected", { count: selectedKeys.length })}
            </Text>
          )
        }
      >
        <Group gap="md" justify="flex-end">
          <Button
            variant="default"
            onClick={active === 0 ? onClose : () => setActive(0)}
            disabled={loading}
          >
            {active === 0 ? t("Cancel") : t("Back")}
          </Button>
          {active === 0 ? (
            <Button onClick={handleNextFromCredentials} loading={loading}>
              {t("Test & continue")}
            </Button>
          ) : (
            <Button
              onClick={handleStartImport}
              loading={loading}
              disabled={!importAll && selectedKeys.length === 0}
            >
              {t("Start import")}
            </Button>
          )}
        </Group>
      </ModalFooter>
    </Modal>
  );
}
