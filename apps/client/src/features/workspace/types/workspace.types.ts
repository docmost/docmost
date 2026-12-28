import { IAuthProvider } from "@/ee/security/types/security.types.ts";

export interface IWorkspace {
  id: string;
  name: string;
  description: string;
  logo: string;
  hostname: string;
  defaultSpaceId: string;
  customDomain: string;
  enableInvite: boolean;
  settings: IWorkspaceSettings;
  status: string;
  enforceSso: boolean;
  stripeCustomerId: string;
  billingEmail: string;
  trialEndAt: Date;
  createdAt: Date;
  updatedAt: Date;
  emailDomains: string[];
  memberCount?: number;
  plan?: string;
  enforceMfa?: boolean;
  aiSearch?: boolean;
  generativeAi?: boolean;
  disablePublicSharing?: boolean;
  disableExport?: boolean;
  allowPublicSpaces?: boolean;
  publicSpacesDirectory?: boolean;
  mcpEnabled?: boolean;
  mcpToolChanges?: Record<string, boolean>;
  aiChatReadOnly?: boolean;
  aiChatWorkspaceKnowledgeOnly?: boolean;
  enforceMcpOauth?: boolean;
  trashRetentionDays?: number;
  restrictApiToAdmins?: boolean;
  disableAnalytics?: boolean;
  pageAnalyticsAccess?: PageAnalyticsAccessLevel;
  analyticsRetentionDays?: number;
  allowMemberTemplates?: boolean;
  htmlBlocks?: boolean;
  allowPersonalSpaces?: boolean;
  defaultPageEditMode?: string;
  defaultLocale?: string;
  isScimEnabled?: boolean;
}

export interface IWorkspaceSettings {
  ai?: IWorkspaceAiSettings;
  sharing?: IWorkspaceSharingSettings;
  export?: IWorkspaceExportSettings;
  api?: IWorkspaceApiSettings;
  analytics?: IWorkspaceAnalyticsSettings;
  templates?: IWorkspaceTemplateSettings;
  htmlBlocks?: IWorkspaceHtmlBlockSettings;
  spaces?: IWorkspaceSpaceSettings;
  publicSpaces?: IWorkspacePublicSpacesSettings;
  defaultPageEditMode?: string;
  defaultLocale?: string;
}

export interface IWorkspaceApiSettings {
  restrictToAdmins?: boolean;
}

export type PageAnalyticsAccessLevel = "everyone" | "editors" | "admins";

export interface IWorkspaceAnalyticsSettings {
  disabled?: boolean;
  pageAccess?: PageAnalyticsAccessLevel;
  retentionDays?: number;
}

export interface IWorkspaceAiSettings {
  search?: boolean;
  generative?: boolean;
  mcp?: boolean;
  mcpTools?: string[];
  enforceMcpOauth?: boolean;
  chat?: boolean;
  chatReadOnly?: boolean;
  chatWorkspaceKnowledgeOnly?: boolean;
}

export interface IWorkspaceSharingSettings {
  disabled?: boolean;
}

export interface IWorkspaceExportSettings {
  disabled?: boolean;
}

export interface IWorkspaceTemplateSettings {
  allowMemberTemplates?: boolean;
}

export interface IWorkspaceHtmlBlockSettings {
  enabled?: boolean;
}

export interface IWorkspaceSpaceSettings {
  allowPersonal?: boolean;
}

export interface IWorkspacePublicSpacesSettings {
  enabled?: boolean;
  directory?: boolean;
}

export type MemberListStatus = "active" | "deactivated" | "deleted" | "all";

export interface ICreateInvite {
  role: string;
  emails: string[];
  groupIds: string[];
  message?: string;
}

export interface IInvitation {
  id: string;
  role: string;
  email: string;
  workspaceId: string;
  invitedById: string;
  createdAt: Date;
  expiresAt: Date;
  enforceSso: boolean;
}

export interface IInvitationLink {
  inviteLink: string;
}

export interface IAcceptInvite {
  invitationId: string;
  name: string;
  password: string;
  token: string;
}

export interface IPublicWorkspace {
  id: string;
  name: string;
  logo: string;
  hostname: string;
  enforceSso: boolean;
  authProviders: IAuthProvider[];
  defaultLocale: string;
}

export interface IVersion {
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
}
