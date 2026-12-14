export interface IPageHistoryUser {
  id: string;
  name: string;
  avatarUrl: string;
}

export interface IPageHistoryAttribution {
  userId: string;
  source: "editor" | "docmost_ai" | "mcp";
  client?: "claude" | "chatgpt" | "cursor" | "vscode";
}

export interface IPageHistory {
  id: string;
  pageId: string;
  title: string;
  content?: any;
  slug: string;
  icon: string;
  coverPhoto: string;
  version: number;
  lastUpdatedById: string;
  workspaceId: string;
  createdAt: string;
  updatedAt: string;
  lastUpdatedBy: IPageHistoryUser | null;
  contributors?: IPageHistoryUser[];
  attributions?: IPageHistoryAttribution[] | null;
}
