import type { ResolvedPage } from "@/ee/base/queries/base-page-resolver-query";
import type { DateFormat } from "@/ee/base/utils/date-format";
import type { DateOperand } from "@docmost/base-formula/client";

export type UserRef = { id: string; name: string | null; avatarUrl: string | null };
export type RowReferences = {
  users: Record<string, UserRef>;
  pages: Record<string, ResolvedPage>;
};

export type BasePropertyType =
  | 'text'
  | 'number'
  | 'select'
  | 'status'
  | 'multiSelect'
  | 'date'
  | 'person'
  | 'file'
  | 'page'
  | 'relation'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'createdAt'
  | 'createdBy'
  | 'lastEditedAt'
  | 'lastEditedBy'
  | 'formula'
  | 'longText';

export type BaseViewType = 'table' | 'kanban' | 'calendar' | 'timeline' | 'form';

export type BaseTemplate = 'kanban' | 'calendar' | 'timeline' | 'form';

export type Choice = {
  id: string;
  name: string;
  color: string;
  category?: 'todo' | 'inProgress' | 'complete';
};

export type SelectTypeOptions = {
  choices: Choice[];
  choiceOrder: string[];
  disableColors?: boolean;
  defaultValue?: string | string[] | null;
};

export type NumberSeparatorStyle =
  | 'none'
  | 'local'
  | 'comma_period'
  | 'period_comma'
  | 'space_comma'
  | 'space_period';

export type NumberTypeOptions = {
  format?: 'plain' | 'currency' | 'percent' | 'progress';
  separators?: NumberSeparatorStyle;
  precision?: number;
  currencyCode?: string;
  currencySymbol?: string;
  defaultValue?: number | null;
};

export type DateTypeOptions = {
  dateFormat?: DateFormat;
  timeFormat?: '12h' | '24h';
  includeTime?: boolean;
};

export type TextTypeOptions = {
  richText?: boolean;
  defaultValue?: string | null;
};

export type CheckboxTypeOptions = {
  defaultValue?: boolean;
};

export type UrlTypeOptions = {
  defaultValue?: string | null;
};

export type EmailTypeOptions = {
  defaultValue?: string | null;
};

export type PersonTypeOptions = {
  allowMultiple?: boolean;
  defaultValue?: string | string[] | null;
};

export type PageTypeOptions = Record<string, never>;

export type RelationTypeOptions = {
  relationId: string;
  targetBaseId: string;
  direction: 'source' | 'target';
  inversePropertyId: string | null;
  allowMultiple: boolean;
};

export type RelationCreateTypeOptions = {
  targetBaseId: string;
  twoWay?: boolean;
  inverseName?: string;
  allowMultiple?: boolean;
};

export type RelationUpdateTypeOptions = {
  allowMultiple?: boolean;
  twoWay?: boolean;
  inverseName?: string;
};

export type RelationPreviewRow = { id: string; title: string };

export type RelationPreview = {
  count: number;
  rows: RelationPreviewRow[];
  restricted?: true;
  // with restricted: the related base is in the trash or deleted
  deleted?: true;
  permissions?: { canEdit: boolean };
};

export type TypeOptions =
  | SelectTypeOptions
  | NumberTypeOptions
  | DateTypeOptions
  | TextTypeOptions
  | CheckboxTypeOptions
  | UrlTypeOptions
  | EmailTypeOptions
  | PersonTypeOptions
  | PageTypeOptions
  | RelationTypeOptions
  | RelationCreateTypeOptions
  | RelationUpdateTypeOptions
  | Record<string, unknown>;

export type IBaseProperty = {
  id: string;
  pageId: string;
  name: string;
  type: BasePropertyType;
  position: string;
  typeOptions: TypeOptions;
  // Set while a background type-conversion job is rewriting cells. The
  // live `type` stays on the old kind until the job commits, so cells
  // render correctly; the column header shows a "Converting…" badge.
  pendingType?: BasePropertyType | null;
  pendingTypeOptions?: TypeOptions | null;
  isPrimary: boolean;
  workspaceId: string;
  createdAt: string;
  updatedAt: string;
};

export type IBaseRow = {
  id: string;
  pageId: string;
  cells: Record<string, unknown>;
  relations?: Record<string, RelationPreview>;
  position: string;
  creatorId: string | null;
  lastUpdatedById: string | null;
  workspaceId: string;
  createdAt: string;
  updatedAt: string;
};

export type ViewSortConfig = {
  propertyId: string;
  direction: 'asc' | 'desc';
};

// Matches the server's engine operator set (core/base/engine/schema.zod.ts).
export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'ncontains'
  | 'startsWith'
  | 'endsWith'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'before'
  | 'after'
  | 'onOrBefore'
  | 'onOrAfter'
  | 'any'
  | 'none'
  | 'all'
  | 'isWithin';

export type DateFilterAnchor = Extract<DateOperand, { mode: 'relative' }>['preset'];

export type DateFilterRange = Extract<DateOperand, { mode: 'range' }>['preset'];

export type DateFilterValue = DateOperand;

export type FilterCondition = {
  propertyId: string;
  op: FilterOperator;
  value?: unknown;
};

export type FilterGroup = {
  op: 'and' | 'or';
  children: Array<FilterCondition | FilterGroup>;
};

export type FilterNode = FilterCondition | FilterGroup;

export const NO_VALUE_CHOICE_ID = '__no_value';

export const KANBAN_CARD_DRAG_TYPE = "base-kanban-card";
export const KANBAN_COLUMN_DRAG_TYPE = "base-kanban-column";
export type KanbanColumn = { key: string; name: string; color?: string; isNoValue: boolean };

export type CalendarLayout = 'month' | 'week';

export type CalendarViewConfig = {
  datePropertyId?: string;
  layout?: CalendarLayout;
  showWeekends?: boolean;
};

export type TimelineZoom =
  | 'hours'
  | 'day'
  | 'week'
  | 'twoWeeks'
  | 'month'
  | 'quarter'
  | 'year'
  | 'fiveYears';

export type TimelineDependencyShift = "overlap" | "keepGap" | "none";

export type TimelineViewConfig = {
  datePropertyId?: string;
  endPropertyId?: string;
  dependencyPropertyId?: string;
  dependencyShift?: TimelineDependencyShift;
  zoom?: TimelineZoom;
  showTable?: boolean;
  tableWidth?: number;
  tablePropertyIds?: string[];
};

export type TimelineViewConfigPatch = {
  [K in keyof TimelineViewConfig]?: TimelineViewConfig[K] | null;
};

export type ViewConfig = {
  sorts?: ViewSortConfig[];
  filter?: FilterGroup;
  visiblePropertyIds?: string[];
  hiddenPropertyIds?: string[];
  propertyWidths?: Record<string, number>;
  propertyOrder?: string[];
  // Kanban
  groupByPropertyId?: string;
  hiddenChoiceIds?: string[];
  choiceOrder?: string[];
  form?: FormConfig;
  calendar?: CalendarViewConfig;
  timeline?: TimelineViewConfig;
};

export type FormFieldConfig = {
  propertyId: string;
  label?: string;
  description?: string;
  required?: boolean;
};

export type FormConfig = {
  title?: string;
  description?: string;
  fields?: FormFieldConfig[];
  submitLabel?: string;
  successTitle?: string;
  successMessage?: string;
  allowResubmit?: boolean;
};

export type FormAccess = 'none' | 'workspace' | 'public';

export type FormShareInfo = {
  viewId: string;
  access: FormAccess;
  key: string | null;
  publicSharingAllowed: boolean;
};

export type UpdateFormShareInput = {
  pageId: string;
  viewId: string;
  access: FormAccess;
  requestId?: string;
};

export type FormFieldType =
  | 'text'
  | 'longText'
  | 'number'
  | 'select'
  | 'multiSelect'
  | 'date'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'person';

export type FormFieldError = 'required' | 'invalid';

export type PublicFormChoice = { id: string; name: string; color: string };

export type PublicFormNumberFormat = {
  format?: NumberTypeOptions['format'];
  precision?: number;
  currencyCode?: string;
  currencySymbol?: string;
};

export type PublicFormField = {
  propertyId: string;
  type: FormFieldType;
  label: string;
  description: string | null;
  required: boolean;
  defaultValue: unknown;
  choices?: PublicFormChoice[];
  numberFormat?: PublicFormNumberFormat;
  allowMultiple?: boolean;
  includeTime?: boolean;
  dateFormat?: DateFormat;
  timeFormat?: '12h' | '24h';
};

export type PublicForm = {
  title: string | null;
  description: string | null;
  submitLabel: string | null;
  successTitle: string | null;
  successMessage: string | null;
  allowResubmit: boolean;
  access: Exclude<FormAccess, 'none'>;
  fields: PublicFormField[];
};

export type FormRespondent = {
  name: string | null;
  email: string;
  avatarUrl: string | null;
};

export type PublicFormResponse =
  | {
      status: 'open';
      form: PublicForm;
      respondent: FormRespondent | null;
      users: Record<string, UserRef>;
    }
  | { status: 'closed' }
  | { status: 'signInRequired'; workspaceName: string };

export type SubmitPublicFormInput = {
  key: string;
  answers: Record<string, unknown>;
  timeZone?: string;
};

export type SubmitFormPreviewInput = {
  pageId: string;
  viewId: string;
  answers: Record<string, unknown>;
  timeZone?: string;
};

export type ViewConfigPatch = {
  [K in keyof Omit<ViewConfig, 'timeline'>]?: ViewConfig[K] | null;
} & {
  timeline?: TimelineViewConfigPatch | null;
};

export type IBaseView = {
  id: string;
  pageId: string;
  name: string;
  type: BaseViewType;
  config: ViewConfig;
  position: string;
  workspaceId: string;
  creatorId: string;
  createdAt: string;
  updatedAt: string;
};

export type IBase = {
  id: string;
  slugId: string;
  name: string;
  description?: string;
  icon?: string;
  pageId?: string;
  spaceId: string;
  workspaceId: string;
  creatorId: string;
  properties: IBaseProperty[];
  views: IBaseView[];
  createdAt: string;
  updatedAt: string;
  permissions?: {
    canEdit: boolean;
    hasRestriction: boolean;
  };
  baseSchemaVersion: number;
};

export type CellCoord = {
  rowId: string;
  propertyId: string;
};

export type EditingCell = CellCoord | null;

export type FocusedCell = CellCoord | null;

export type CreateBaseInput = {
  name: string;
  description?: string;
  icon?: string;
  pageId?: string;
  spaceId: string;
};

export type UpdateBaseInput = {
  pageId: string;
  name?: string;
  description?: string;
  icon?: string;
};

export type CreatePropertyInput = {
  pageId: string;
  name: string;
  type: BasePropertyType;
  typeOptions?: TypeOptions;
  requestId?: string;
};

export type UpdatePropertyInput = {
  propertyId: string;
  pageId: string;
  name?: string;
  type?: BasePropertyType;
  typeOptions?: TypeOptions;
  requestId?: string;
};

export type DeletePropertyInput = {
  propertyId: string;
  pageId: string;
  requestId?: string;
};

export type ReorderPropertyInput = {
  propertyId: string;
  pageId: string;
  position: string;
  requestId?: string;
};

export type CreateRowInput = {
  pageId: string;
  cells?: Record<string, unknown>;
  afterRowId?: string;
  position?: string;
  requestId?: string;
};

export type UpdateRowInput = {
  rowId: string;
  pageId: string;
  cells: Record<string, unknown>;
  position?: string;
  requestId?: string;
};

export type RescheduleRowInput = {
  pageId: string;
  viewId: string;
  rowId: string;
  cells: Record<string, unknown>;
  timeZone: string;
  requestId?: string;
};

export type RescheduleRowResult = {
  rows: {
    rowId: string;
    cells: Record<string, unknown>;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  }[];
  moved: number;
  loop: boolean;
  updatedAt: string;
};

export type UndoRescheduleInput = {
  pageId: string;
  viewId: string;
  rows: {
    rowId: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  }[];
  requestId?: string;
};

export type UndoRescheduleResult = {
  rows: { rowId: string; cells: Record<string, unknown> }[];
  restored: number;
  skipped: number;
  updatedAt: string;
};

export type DeleteRowInput = {
  rowId: string;
  pageId: string;
  requestId?: string;
};

export type DeleteRowsInput = {
  pageId: string;
  rowIds: string[];
  requestId?: string;
};

export type ReorderRowInput = {
  rowId: string;
  pageId: string;
  position: string;
  requestId?: string;
};

export type CreateViewInput = {
  pageId: string;
  name: string;
  type?: BaseViewType;
  config?: ViewConfig;
};

export type UpdateViewInput = {
  viewId: string;
  pageId: string;
  name?: string;
  type?: BaseViewType;
  config?: ViewConfigPatch;
  expectedForm?: FormConfig;
  position?: string;
  requestId?: string;
};

export type DeleteViewInput = {
  viewId: string;
  pageId: string;
};

export type UpdatePropertyResult = {
  property: IBaseProperty;
  // Non-null when a background type-conversion job was started. Listen for base:schema:bumped to detect completion.
  jobId: string | null;
};

// Local-first per-view draft stored in localStorage (userId, baseId, viewId).
// Absent filter or sorts means "inherit the baseline for that axis".
export type BaseViewDraft = {
  filter?: FilterGroup;
  sorts?: ViewSortConfig[];
  // ISO timestamp written on each put; diagnostic only, not read by logic.
  updatedAt: string;
};

export type {
  FormulaTypeOptions,
  FormulaResultType,
  ErrorCell as FormulaErrorCell,
  ErrorCode as FormulaErrorCode,
} from "@docmost/base-formula/client";
export { isErrorCell as isFormulaErrorCell } from "@docmost/base-formula/client";
