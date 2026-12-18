import api from "@/lib/api-client";
import {
  IPageVerificationInfo,
  ISetupVerification,
  IUpdateVerification,
  IVerificationChanges,
  VerificationDecision,
  IVerificationListItem,
  IVerificationListParams,
} from "@/ee/page-verification/types/page-verification.types";
import { IPagination } from "@/lib/types";

export async function getVerificationInfo(
  pageId: string,
): Promise<IPageVerificationInfo> {
  const req = await api.post<IPageVerificationInfo>(
    "/pages/verification-info",
    { pageId },
    { timeout: 10_000 },
  );
  return req.data;
}

export async function getVerificationChanges(
  pageId: string,
  includeProperties = false,
): Promise<IVerificationChanges> {
  const req = await api.post<IVerificationChanges>(
    includeProperties
      ? "/pages/properties/verification-changes"
      : "/pages/verification-changes",
    { pageId },
  );
  return req.data;
}

export async function setupVerification(
  data: ISetupVerification,
): Promise<void> {
  await api.post("/pages/create-verification", data);
}

export async function updateVerification(
  data: IUpdateVerification,
): Promise<void> {
  await api.post("/pages/update-verification", data);
}

export async function removeVerification(pageId: string): Promise<void> {
  await api.post("/pages/delete-verification", { pageId });
}

export async function getReviewRevision(pageId: string, signal: AbortSignal) {
  const { data } = await api.post<{ reviewRevision: string }>(
    "/pages/verification-revision",
    { pageId },
    { signal },
  );
  return data.reviewRevision;
}

export async function verifyPage(
  decision: VerificationDecision,
): Promise<void> {
  await api.post("/pages/verify", decision);
}

export async function submitForApproval(pageId: string): Promise<void> {
  await api.post("/pages/submit-for-approval", { pageId });
}

export async function rejectApproval(
  data: VerificationDecision & {
    comment?: string;
  },
): Promise<void> {
  await api.post("/pages/reject-approval", data);
}

export async function markObsolete(pageId: string): Promise<void> {
  await api.post("/pages/mark-obsolete", { pageId });
}

export async function getVerificationList(
  params?: IVerificationListParams,
): Promise<IPagination<IVerificationListItem>> {
  const req = await api.post("/pages/verifications", { ...params });
  return req.data;
}
