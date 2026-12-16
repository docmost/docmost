import { useRef, useState } from "react";
import { Accordion, Alert, Button, Code, FileInput, Group, Stack, Text, Textarea } from "@mantine/core";
import { IconFileUpload } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { ImportPlan, RunInfo } from "./notion-import.types";
import { planError, readManifest } from "./notion-plan";

interface AccessManifestProps {
  run: RunInfo;
  plan: ImportPlan;
  onChange: (plan: ImportPlan) => void;
}

export function AccessManifest({ run, plan, onChange }: AccessManifestProps) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const resetFile = useRef<() => void>(null);
  const example = {
    version: 1,
    sourceWorkspaceId: run.sourceWorkspaceId,
    groups: [{ id: "editors", name: "Editors", memberIds: ["notion-user-id"] }],
    pagePermissions: [{ pageId: run.roots[0], access: "restricted", grants: [{ groupId: "editors", role: "reader" }] }],
  };

  function load(json: string) {
    setError("");
    setMessage("");
    try {
      const changed = readManifest(json, plan, run.sourceWorkspaceId);
      const invalid = planError(changed, run.roots);
      if (invalid) throw new Error(invalid);
      onChange(changed);
      setText("");
      setMessage(t("Manifest loaded. Review its groups and page rules before saving the plan."));
    } catch (err) {
      setError(t((err as Error).message));
    }
  }

  return (
    <Stack gap="md" miw={0}>
      <Text c="dimmed" size="sm">
        {t("Import version 1 JSON after mapping the referenced people. Matching group IDs and page rules replace their draft entries. Other entries stay in the plan.")}
      </Text>
      <FileInput
        label={t("Open a JSON manifest")}
        placeholder={t("Choose {{format}} file", { format: "JSON" })}
        leftSection={<IconFileUpload size={16} aria-hidden />}
        accept=".json,application/json"
        value={null}
        resetRef={resetFile}
        w={360}
        maw="100%"
        onChange={async (file) => {
          if (!file) return;
          try {
            load(await file.text());
          } catch {
            setMessage("");
            setError(t("Could not read the manifest file."));
          } finally {
            resetFile.current?.();
          }
        }}
      />
      <Textarea
        label={t("Or paste manifest JSON")}
        value={text}
        autosize
        minRows={3}
        maxRows={10}
        spellCheck={false}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <Group>
        <Button variant="default" size="xs" disabled={!text.trim()} onClick={() => load(text)}>
          {t("Load into draft")}
        </Button>
      </Group>
      {message && <Text size="sm" role="status">{message}</Text>}
      {error && <Alert color="red">{error}</Alert>}

      <Accordion order={4}>
        <Accordion.Item value="example">
          <Accordion.Control>{t("Manifest example")}</Accordion.Control>
          <Accordion.Panel><Code block>{JSON.stringify(example, null, 2)}</Code></Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </Stack>
  );
}
