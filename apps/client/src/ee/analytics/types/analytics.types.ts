export type AnalyticsPeriodDays = 7 | 30 | 90 | 365;

export type PageViewType = "view" | "engaged";

export interface IAnalyticsPeriod {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  days: number;
  interval: "day" | "week";
  timezone: string;
}

export interface IAnalyticsUser {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  disabled: boolean;
}

export interface IAnalyticsPage {
  id: string;
  slugId: string;
  title: string | null;
  icon: string | null;
  isBase: boolean;
  spaceId: string;
  spaceName: string | null;
  spaceSlug: string;
  createdAt: string;
  updatedAt: string;
}

export interface IAnalyticsSpace {
  id: string;
  name: string | null;
  slug: string;
  logo: string | null;
  isPersonal: boolean;
  archivedAt: string | null;
}

export interface IViewTotals {
  views: number;
  viewers: number;
  engagedViews: number;
  engagedViewers: number;
  memberViewers: number;
  anonymousViews: number;
  pages: number;
}

export interface IActivityTotals extends IViewTotals {
  edits: number;
  editors: number;
  pagesEdited: number;
  pagesCreated: number;
  comments: number;
  activeMembers: number;
}

export interface IViewSeriesPoint {
  bucket: string;
  views: number;
  viewers: number;
}

export interface IActivitySeriesPoint extends IViewSeriesPoint {
  edits: number;
  pagesCreated: number;
  comments: number;
}

export interface IHeatmapCell {
  weekday: number;
  hour: number;
  views: number;
}

export interface IPageAnalytics {
  period: IAnalyticsPeriod;
  totals: IViewTotals;
  previousTotals: IViewTotals | null;
  series: IViewSeriesPoint[];
  viewers: {
    user: IAnalyticsUser;
    views: number;
    lastViewedAt: string;
    engaged: boolean;
  }[];
  contributors: {
    user: IAnalyticsUser;
    edits: number;
    lastEditedAt: string;
  }[];
  creator: IAnalyticsUser | null;
  lastUpdatedBy: IAnalyticsUser | null;
  createdAt: string;
  updatedAt: string;
}

export interface IPageAnalyticsSummary {
  views: number;
  viewers: number;
}

export interface IAnalyticsOverview {
  period: IAnalyticsPeriod;
  totals: IActivityTotals;
  previousTotals: IActivityTotals | null;
  series: IActivitySeriesPoint[];
  previousSeries: IActivitySeriesPoint[] | null;
  memberCount: number | null;
  heatmap: IHeatmapCell[];
  topPages: { page: IAnalyticsPage; views: number; viewers: number }[];
  topSpaces: { space: IAnalyticsSpace; views: number; viewers: number }[];
  topViewers: { user: IAnalyticsUser; views: number; pages: number }[];
  topContributors: { user: IAnalyticsUser; edits: number; pages: number }[];
}

export interface IPageActivityRow {
  page: IAnalyticsPage;
  views: number;
  viewers: number;
  engagedViews: number;
  lastViewedAt: string | null;
  edits: number;
  comments: number;
}

export interface IAnalyticsPages {
  period: IAnalyticsPeriod;
  items: IPageActivityRow[];
}

export interface ISpaceActivityRow {
  space: IAnalyticsSpace;
  views: number;
  viewers: number;
  pagesViewed: number;
  lastViewedAt: string | null;
  edits: number;
  contributors: number;
  pagesCreated: number;
  comments: number;
}

export interface IAnalyticsSpaces {
  period: IAnalyticsPeriod;
  items: ISpaceActivityRow[];
}

export type MemberSortKey =
  | "name"
  | "views"
  | "pagesViewed"
  | "edits"
  | "pagesCreated"
  | "comments"
  | "lastActiveAt";

export type MemberStatus = "all" | "active" | "inactive";

export interface IMemberActivityRow {
  user: IAnalyticsUser;
  role: string | null;
  views: number;
  pagesViewed: number;
  engagedViews: number;
  edits: number;
  pagesEdited: number;
  pagesCreated: number;
  comments: number;
  lastActiveAt: string | null;
}

export interface IAnalyticsMembers {
  period: IAnalyticsPeriod;
  items: IMemberActivityRow[];
  total: number;
  memberCount: number;
  activeCount: number;
  page: number;
  limit: number;
}

export interface IMembersParams {
  page: number;
  limit: number;
  query?: string;
  sort: MemberSortKey;
  order: "asc" | "desc";
  status: MemberStatus;
}

export interface ISearchTotals {
  searches: number;
  searchers: number;
  clicks: number;
  zeroResults: number;
}

export interface ISearchQueryRow {
  query: string;
  searches: number;
  searchers: number;
  clicks: number;
  avgResults: number;
  zeroResults: number;
  lastSearchedAt: string;
}

export interface IAnalyticsSearches {
  period: IAnalyticsPeriod;
  totals: ISearchTotals;
  previousTotals: ISearchTotals | null;
  series: { bucket: string; searches: number }[];
  previousSeries: { bucket: string; searches: number }[] | null;
  queries: ISearchQueryRow[];
  zeroResultQueries: ISearchQueryRow[];
}

export interface IPeriodParams {
  days: AnalyticsPeriodDays;
  timezone: string;
}
