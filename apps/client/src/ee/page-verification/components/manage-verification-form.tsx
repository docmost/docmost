import { useState } from "react";
import {
  Button,
  Center,
  Checkbox,
  Divider,
  Group,
  Loader,
  Stack,
  Text,
  Textarea,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n.ts";
import { reviewChangesAtom } from "@/ee/page-verification/atoms/review-changes-atom";
import { canReviewChanges } from "@/ee/page-verification/page-verification.utils";
import {
  useMarkObsoleteMutation,
  usePageVerificationInfoQuery,
  useRejectApprovalMutation,
  useReviewConfirmation,
  useRemoveVerificationMutation,
  useSubmitForApprovalMutation,
  useUpdateVerificationMutation,
  useVerifyPageMutation,
} from "@/ee/page-verification/queries/page-verification-query";
import {
  ExpirationMode,
  IPageVerificationInfo,
  PeriodUnit,
} from "@/ee/page-verification/types/page-verification.types";
import { useTimeAgo } from "@/hooks/use-time-ago";
import { VerifierList } from "./verifier-list";
import {
  ExpirationFields,
  PERIOD_AMOUNT_MIN,
  PERIOD_UNIT_MAX_AMOUNT,
  toLocalDateString,
} from "./expiration-fields";
import { VerifierPicker } from "./verifier-picker";
import { MAX_VERIFIERS } from "./user-option";
import { ModalFooter } from "@/components/ui/modal-footer";

type ManageVerificationFormProps = {
  pageId: string;
  onClose: () => void;
};

export function ManageVerificationForm({
  pageId,
  onClose,
}: ManageVerificationFormProps) {
  const { data: info, isLoading } = usePageVerificationInfoQuery(pageId);

  if (isLoading || !info) {
    return (
      <Center py="xl">
        <Loader size="sm" />
      </Center>
    );
  }

  if (info.type === "qms") {
    return <QmsManageContent pageId={pageId} info={info} onClose={onClose} />;
  }

  return (
    <ExpiringManageContent pageId={pageId} info={info} onClose={onClose} />
  );
}

type ManageContentProps = {
  pageId: string;
  info: IPageVerificationInfo;
  onClose: () => void;
};

function ReviewChangesButton({
  pageId,
  info,
}: Pick<ManageContentProps, "pageId" | "info">) {
  const { t } = useTranslation();
  const setReviewChanges = useSetAtom(reviewChangesAtom);

  if (!canReviewChanges(info)) return null;

  return (
    <div>
      <Button
        variant="light"
        size="compact-sm"
        onClick={() => setReviewChanges({ pageId, source: "modal" })}
      >
        {t("Review changes")}
      </Button>
    </div>
  );
}

function ExpiringManageContent({ pageId, info, onClose }: ManageContentProps) {
  const { t } = useTranslation();
  const verifyMutation = useVerifyPageMutation();
  const removeMutation = useRemoveVerificationMutation();
  const updateMutation = useUpdateVerificationMutation();
  const { confirmed, setConfirmed, reviewRevision, reset, failed } =
    useReviewConfirmation(pageId, !!info.permissions?.canVerify);

  const initialMode: ExpirationMode = (info.mode as ExpirationMode) ?? "period";
  const initialPeriodAmount = info.periodAmount ?? 1;
  const initialPeriodUnit: PeriodUnit =
    (info.periodUnit as PeriodUnit) ?? "month";
  const initialFixedDate =
    initialMode === "fixed" && info.expiresAt
      ? toLocalDateString(info.expiresAt)
      : "";

  const [mode, setMode] = useState<ExpirationMode>(initialMode);
  const [periodAmount, setPeriodAmount] = useState<number>(initialPeriodAmount);
  const [periodUnit, setPeriodUnit] = useState<PeriodUnit>(initialPeriodUnit);
  const [fixedDate, setFixedDate] = useState<string>(initialFixedDate);

  const verifiedAtAgo = useTimeAgo(info.verifiedAt ?? new Date().toISOString());
  const invalidatedAtAgo = useTimeAgo(
    info.invalidatedAt ?? new Date().toISOString(),
  );

  const hasExpirationChange =
    mode !== initialMode ||
    (mode === "period" &&
      (periodAmount !== initialPeriodAmount ||
        periodUnit !== initialPeriodUnit)) ||
    (mode === "fixed" && fixedDate !== initialFixedDate);

  const periodValid =
    mode !== "period" ||
    (Number.isInteger(periodAmount) &&
      periodAmount >= PERIOD_AMOUNT_MIN &&
      periodAmount <= PERIOD_UNIT_MAX_AMOUNT[periodUnit]);
  const fixedDateValid =
    mode !== "fixed" ||
    (!!fixedDate && new Date(fixedDate).getTime() > Date.now());
  const canSaveExpiration = hasExpirationChange && periodValid && fixedDateValid;

  const storedFixedExpired =
    info.mode === "fixed" &&
    !!info.expiresAt &&
    new Date(info.expiresAt).getTime() <= Date.now();

  const existingVerifierIds = info.verifiers?.map((v) => v.id) ?? [];

  const handleVerify = () => {
    if (!confirmed || !reviewRevision) return;
    verifyMutation.mutate(
      { pageId, reviewRevision },
      {
        onError: reset,
        onSuccess: () => {
          setConfirmed(false);
          onClose();
        },
      },
    );
  };

  const handleRemove = () => {
    modals.openConfirmModal({
      title: t("Remove verification"),
      children: (
        <Text size="sm">
          {t("Are you sure you want to remove verification from this page?")}
        </Text>
      ),
      labels: { confirm: t("Remove"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => removeMutation.mutate(pageId, { onSuccess: onClose }),
    });
  };

  const handleSaveExpiration = () => {
    if (!canSaveExpiration) return;
    updateMutation.mutate({
      pageId,
      mode,
      ...(mode === "period" && {
        periodAmount,
        periodUnit,
      }),
      ...(mode === "fixed" &&
        fixedDate && {
          fixedExpiresAt: new Date(fixedDate).toISOString(),
        }),
    });
  };

  const handleRemoveVerifier = (userId: string) => {
    if (!info.verifiers) return;
    const remaining = info.verifiers
      .filter((v) => v.id !== userId)
      .map((v) => v.id);
    updateMutation.mutate({ pageId, verifierIds: remaining });
  };

  const handleAddVerifier = (userId: string) => {
    if (!info.verifiers) return;
    if (info.verifiers.some((v) => v.id === userId)) return;
    const verifierIds = [...info.verifiers.map((v) => v.id), userId];
    updateMutation.mutate({ pageId, verifierIds });
  };

  const status = info.status;

  return (
    <>
      <Stack>
        <Text size="sm" c="dimmed">
          {t("Assigned verifiers must periodically re-verify this page.")}
        </Text>

        {status === "invalidated" && info.invalidatedAt && (
          <Text size="sm">
            {t("Changed by {{name}} {{time}}", {
              name: info.invalidatedBy?.name ?? t("Someone"),
              time: invalidatedAtAgo,
            })}
          </Text>
        )}

        {info.verifiedBy && (
          <Group gap="sm">
            <div>
              <Text size="sm">
                {status === "expired"
                  ? t("Last verified by {{name}} {{time}} (expired)", {
                      name: info.verifiedBy.name,
                      time: verifiedAtAgo,
                    })
                  : status === "invalidated"
                  ? t("Last verified by {{name}} {{time}}", {
                      name: info.verifiedBy.name,
                      time: verifiedAtAgo,
                    })
                  : t("Verified by {{name}} {{time}}", {
                      name: info.verifiedBy.name,
                      time: verifiedAtAgo,
                    })}
              </Text>
              {info.expiresAt && status !== "invalidated" && (
                <Text size="xs" c="dimmed">
                  {t(status === "expired" ? "Expired {{date}}" : "Expires {{date}}", {
                    date: new Date(info.expiresAt).toLocaleDateString(
                      i18n.language,
                      {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      },
                    ),
                  })}
                </Text>
              )}
            </div>
          </Group>
        )}

        <ReviewChangesButton pageId={pageId} info={info} />
        {failed && (
          <Button variant="subtle" onClick={reset}>
            {t("Could not load the current version. Try again")}
          </Button>
        )}

        <Divider />

        {info.verifiers && info.verifiers.length > 0 && (
          <>
            <div>
              <Text size="sm" fw={600} c="dimmed" mb={4}>
                {t("Verifiers")}
              </Text>
              <VerifierList
                verifiers={info.verifiers}
                canManage={info.permissions?.canManage}
                onRemove={
                  info.permissions?.canManage ? handleRemoveVerifier : undefined
                }
              />
              {info.permissions?.canManage &&
                info.verifiers.length < MAX_VERIFIERS && (
                  <div style={{ marginTop: "var(--mantine-spacing-xs)" }}>
                    <VerifierPicker
                      excludeIds={existingVerifierIds}
                      onSelect={(user) => handleAddVerifier(user.value)}
                    />
                  </div>
                )}
            </div>
            <Divider />
          </>
        )}

        {info.permissions?.canManage && (
          <>
            <div>
              <Text size="sm" fw={600} mb={6}>
                {t("Expiration")}
              </Text>
              <ExpirationFields
                mode={mode}
                periodAmount={periodAmount}
                periodUnit={periodUnit}
                fixedDate={fixedDate}
                onModeChange={setMode}
                onPeriodAmountChange={setPeriodAmount}
                onPeriodUnitChange={setPeriodUnit}
                onFixedDateChange={setFixedDate}
                baseDate={
                  info.verifiedAt ? new Date(info.verifiedAt) : undefined
                }
              />
              {hasExpirationChange && (
                <Button
                  size="compact-sm"
                  mt="xs"
                  onClick={handleSaveExpiration}
                  loading={updateMutation.isPending}
                  disabled={!canSaveExpiration}
                >
                  {t("Save")}
                </Button>
              )}
            </div>
            <Divider />
          </>
        )}

        {info.permissions?.canVerify && (
          <div>
            <Text size="sm" fw={600} mb={4}>
              {t("Confirm")}
            </Text>
            <Checkbox
              label={t("I've reviewed this page for accuracy")}
              disabled={!reviewRevision}
              checked={confirmed}
              onChange={(event) => setConfirmed(event.currentTarget.checked)}
            />
            {storedFixedExpired && (
              <Text size="xs" c="red" mt={6}>
                {t("The fixed expiration date has passed.")}
              </Text>
            )}
          </div>
        )}
      </Stack>
      <ModalFooter
        leftSection={
          info.permissions?.canManage && (
            <Button
              variant="subtle"
              color="red"
              size="compact-sm"
              onClick={handleRemove}
              loading={removeMutation.isPending}
            >
              {t("Remove verification")}
            </Button>
          )
        }
      >
        {info.permissions?.canVerify && (
          <Button
            onClick={handleVerify}
            disabled={!confirmed || storedFixedExpired}
            loading={verifyMutation.isPending}
            color={status === "expired" ? "red" : undefined}
            ml="auto"
          >
            {t("Verify")}
          </Button>
        )}
      </ModalFooter>
    </>
  );
}

function QmsManageContent({ pageId, info, onClose }: ManageContentProps) {
  const { t } = useTranslation();
  const verifyMutation = useVerifyPageMutation();
  const submitMutation = useSubmitForApprovalMutation();
  const rejectMutation = useRejectApprovalMutation();
  const obsoleteMutation = useMarkObsoleteMutation();
  const removeMutation = useRemoveVerificationMutation();
  const updateMutation = useUpdateVerificationMutation();
  const { confirmed, setConfirmed, reviewRevision, reviewKey, reset, failed } =
    useReviewConfirmation(
      pageId,
      info.status === "in_approval" && !!info.permissions?.canVerify,
    );
  const [rejectRevision, setRejectRevision] = useState<string>();
  const showRejectForm = !!reviewKey && rejectRevision === reviewKey;
  const [rejectComment, setRejectComment] = useState("");
  const verifiedAtAgo = useTimeAgo(info.verifiedAt ?? new Date().toISOString());
  const requestedAtAgo = useTimeAgo(
    info.requestedAt ?? new Date().toISOString(),
  );
  const rejectedAtAgo = useTimeAgo(info.rejectedAt ?? new Date().toISOString());
  const invalidatedAtAgo = useTimeAgo(
    info.invalidatedAt ?? new Date().toISOString(),
  );

  const status = info.status;

  const existingVerifierIds = info.verifiers?.map((v) => v.id) ?? [];

  const handleSubmitForApproval = () => {
    submitMutation.mutate(pageId, { onSuccess: onClose });
  };

  const handleVerify = () => {
    if (!confirmed || !reviewRevision) return;
    verifyMutation.mutate(
      { pageId, reviewRevision },
      {
        onError: reset,
        onSuccess: () => {
          setConfirmed(false);
          onClose();
        },
      },
    );
  };

  const handleReject = () => {
    if (!showRejectForm || !reviewRevision) return;
    rejectMutation.mutate(
      { pageId, reviewRevision, comment: rejectComment || undefined },
      {
        onError: () => {
          setRejectRevision(undefined);
          reset();
        },
        onSuccess: () => {
          setRejectRevision(undefined);
          setRejectComment("");
          onClose();
        },
      },
    );
  };

  const handleMarkObsolete = () => {
    modals.openConfirmModal({
      title: t("Mark as obsolete"),
      children: (
        <Stack gap="xs">
          <Text size="sm">
            {t(
              "Are you sure you want to mark this page as obsolete? This action cannot be undone.",
            )}
          </Text>
          <Text size="sm" c="dimmed">
            {t(
              "To restore this page, you will need to remove verification and set it up again.",
            )}
          </Text>
        </Stack>
      ),
      labels: { confirm: t("Mark obsolete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () =>
        obsoleteMutation.mutate(pageId, { onSuccess: onClose }),
    });
  };

  const handleRemove = () => {
    modals.openConfirmModal({
      title: t("Remove verification"),
      children: (
        <Text size="sm">
          {t("Are you sure you want to remove verification from this page?")}
        </Text>
      ),
      labels: { confirm: t("Remove"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => removeMutation.mutate(pageId, { onSuccess: onClose }),
    });
  };

  const handleRemoveVerifier = (userId: string) => {
    if (!info.verifiers) return;
    const remaining = info.verifiers
      .filter((v) => v.id !== userId)
      .map((v) => v.id);
    updateMutation.mutate({ pageId, verifierIds: remaining });
  };

  const handleAddVerifier = (userId: string) => {
    if (!info.verifiers) return;
    if (info.verifiers.some((v) => v.id === userId)) return;
    const verifierIds = [...info.verifiers.map((v) => v.id), userId];
    updateMutation.mutate({ pageId, verifierIds });
  };

  const canManageVerifiers =
    info.permissions?.canManage && status !== "obsolete";

  return (
    <>
      <Stack>
        <Text size="sm" c="dimmed">
          {t("Pages move through draft, approval, and approved stages.")}
        </Text>

        {status === "draft" && (
          <>
            {info.rejectedBy && info.rejectedAt && (
              <div>
                <Text size="sm" c="red">
                  {t("Returned by {{name}} {{time}}", {
                    name: info.rejectedBy.name,
                    time: rejectedAtAgo,
                  })}
                </Text>
                {info.rejectionComment && (
                  <Text size="sm" c="dimmed" mt={4} fs="italic">
                    &ldquo;{info.rejectionComment}&rdquo;
                  </Text>
                )}
              </div>
            )}
            {!info.rejectedBy &&
              (info.invalidatedAt ? (
                <Text size="sm">
                  {t("Changed by {{name}} {{time}}. Submit it for approval again.", {
                    name: info.invalidatedBy?.name ?? t("Someone"),
                    time: invalidatedAtAgo,
                  })}
                </Text>
              ) : (
                <Text size="sm">{t("No approval has been requested yet.")}</Text>
              ))}
          </>
        )}

        {status === "in_approval" && (
          <div>
            <Text size="sm">
              {t("Submitted by {{name}} {{time}}", {
                name: info.requestedBy?.name ?? t("Someone"),
                time: requestedAtAgo,
              })}
            </Text>
          </div>
        )}

        {status === "approved" && info.verifiedBy && (
          <div>
            <Text size="sm">
              {t("Approved by {{name}} {{time}}", {
                name: info.verifiedBy.name,
                time: verifiedAtAgo,
              })}
            </Text>
          </div>
        )}

        {status === "obsolete" && (
          <Text size="sm" c="dimmed">
            {t("This document has been marked as obsolete.")}
          </Text>
        )}

        <ReviewChangesButton pageId={pageId} info={info} />
        {failed && (
          <Button variant="subtle" onClick={reset}>
            {t("Could not load the current version. Try again")}
          </Button>
        )}

        <Divider />

        {info.verifiers && info.verifiers.length > 0 && (
          <>
            <div>
              <Text size="sm" fw={600} c="dimmed" mb={4}>
                {t("Verifiers")}
              </Text>
              <VerifierList
                verifiers={info.verifiers}
                canManage={canManageVerifiers}
                onRemove={canManageVerifiers ? handleRemoveVerifier : undefined}
              />
              {canManageVerifiers && info.verifiers.length < MAX_VERIFIERS && (
                <div style={{ marginTop: "var(--mantine-spacing-xs)" }}>
                  <VerifierPicker
                    excludeIds={existingVerifierIds}
                    onSelect={(user) => handleAddVerifier(user.value)}
                  />
                </div>
              )}
            </div>
            <Divider />
          </>
        )}

        {status === "in_approval" && info.permissions?.canVerify && (
          <>
            {showRejectForm ? (
              <div>
                <Text size="sm" fw={600} mb={4}>
                  {t("Rejection comment")}
                </Text>
                <Textarea
                  aria-label={t("Rejection comment")}
                  value={rejectComment}
                  onChange={(e) => setRejectComment(e.currentTarget.value)}
                  placeholder={t("Reason for returning this document...")}
                  minRows={2}
                  variant="filled"
                  maxLength={500}
                />
                <Group justify="flex-end" mt="sm" gap="xs">
                  <Button
                    variant="subtle"
                    color="gray"
                    size="compact-sm"
                    onClick={() => {
                      setRejectRevision(undefined);
                      setRejectComment("");
                    }}
                  >
                    {t("Cancel")}
                  </Button>
                  <Button
                    color="red"
                    onClick={handleReject}
                    loading={rejectMutation.isPending}
                  >
                    {t("Confirm rejection")}
                  </Button>
                </Group>
              </div>
            ) : (
              <div>
                <Checkbox
                  label={t("I've reviewed this page for accuracy")}
                  disabled={!reviewRevision}
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.currentTarget.checked)}
                />
              </div>
            )}
          </>
        )}
      </Stack>
      <ModalFooter
        leftSection={
          info.permissions?.canManage && (
            <Button
              variant="subtle"
              color="red"
              size="compact-sm"
              onClick={handleRemove}
              loading={removeMutation.isPending}
            >
              {t("Remove verification")}
            </Button>
          )
        }
      >
        <Group gap="xs" ml="auto">
          {status === "draft" && info.permissions?.canSubmitForApproval && (
            <Button
              onClick={handleSubmitForApproval}
              loading={submitMutation.isPending}
            >
              {t("Submit for approval")}
            </Button>
          )}

          {status === "in_approval" &&
            info.permissions?.canVerify &&
            !showRejectForm && (
              <>
                <Button
                  variant="light"
                  color="red"
                  disabled={!reviewRevision}
                  onClick={() => {
                    if (reviewKey !== rejectRevision) setRejectComment("");
                    setRejectRevision(reviewKey);
                  }}
                >
                  {t("Reject")}
                </Button>
                <Button
                  onClick={handleVerify}
                  disabled={!confirmed}
                  loading={verifyMutation.isPending}
                >
                  {t("Approve")}
                </Button>
              </>
            )}

          {status === "approved" && (
            <>
              {info.permissions?.canSubmitForApproval && (
                <Button
                  variant="light"
                  onClick={handleSubmitForApproval}
                  loading={submitMutation.isPending}
                >
                  {t("Re-submit for approval")}
                </Button>
              )}
              {info.permissions?.canMarkObsolete && (
                <Button
                  variant="light"
                  color="gray"
                  onClick={handleMarkObsolete}
                  loading={obsoleteMutation.isPending}
                >
                  {t("Mark obsolete")}
                </Button>
              )}
            </>
          )}
        </Group>
      </ModalFooter>
    </>
  );
}
