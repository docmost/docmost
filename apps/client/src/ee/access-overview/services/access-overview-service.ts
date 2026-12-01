import api from "@/lib/api-client";
import { IPagination, QueryParams } from "@/lib/types";
import {
  IAccessSpace,
  IGroupAccessSummary,
  IMemberAccessGroup,
  IMemberAccessSpace,
  IMemberAccessSummary,
} from "@/ee/access-overview/types/access-overview.types";

export async function getMemberAccessSummary(
  userId: string,
): Promise<IMemberAccessSummary> {
  const req = await api.post("/access-overview/member-summary", { userId });
  return req.data;
}

export async function getMemberAccessSpaces(
  params: { userId: string } & QueryParams,
): Promise<IPagination<IMemberAccessSpace>> {
  const req = await api.post("/access-overview/member-spaces", params);
  return req.data;
}

export async function getMemberAccessGroups(
  params: { userId: string } & QueryParams,
): Promise<IPagination<IMemberAccessGroup>> {
  const req = await api.post("/access-overview/member-groups", params);
  return req.data;
}

export async function getGroupAccessSummary(
  groupId: string,
): Promise<IGroupAccessSummary> {
  const req = await api.post("/access-overview/group-summary", { groupId });
  return req.data;
}

export async function getGroupAccessSpaces(
  params: { groupId: string } & QueryParams,
): Promise<IPagination<IAccessSpace>> {
  const req = await api.post("/access-overview/group-spaces", params);
  return req.data;
}
