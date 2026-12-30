export enum QueueName {
  EMAIL_QUEUE = '{email-queue}',
  ATTACHMENT_QUEUE = '{attachment-queue}',
  GENERAL_QUEUE = '{general-queue}',
  BILLING_QUEUE = '{billing-queue}',
  FILE_TASK_QUEUE = '{file-task-queue}',
  CONFLUENCE_IMPORT_QUEUE = '{confluence-import-queue}',
  SEARCH_QUEUE = '{search-queue}',
  AI_QUEUE = '{ai-queue}',
  HISTORY_QUEUE = '{history-queue}',
  NOTIFICATION_QUEUE = '{notification-queue}',
  INTEGRATION_QUEUE = '{integration-queue}',
  AUDIT_QUEUE = '{audit-queue}',
  SLACK_INBOUND = '{slack-inbound}',
  // /docmost ask takes seconds, so it stays off the inbound event queue
  SLACK_ASK = '{slack-ask}',
  // Outbound DMs, kept off the inbound event queue
  SLACK_NOTIFY = '{slack-notify}',
  BASE_QUEUE = '{base-queue}',
  BASE_IMPORT_QUEUE = '{base-import-queue}',
  SIEM_QUEUE = '{siem-queue}',
}

export enum QueueJob {
  SEND_EMAIL = 'send-email',
  DELETE_SPACE_ATTACHMENTS = 'delete-space-attachments',
  ATTACHMENT_INDEX_CONTENT = 'attachment-index-content',
  ATTACHMENT_INDEXING = 'attachment-indexing',
  DELETE_PAGE_ATTACHMENTS = 'delete-page-attachments',
  DELETE_UNUSED_COVER = 'delete-unused-cover',
  DELETE_AI_CHAT_ATTACHMENTS = 'delete-ai-chat-attachments',
  DELETE_TEMPLATE_ATTACHMENTS = 'delete-template-attachments',

  DELETE_USER_AVATARS = 'delete-user-avatars',

  PAGE_BACKLINKS = 'page-backlinks',
  ADD_PAGE_WATCHERS = 'add-page-watchers',

  STRIPE_SEATS_SYNC = 'sync-stripe-seats',
  TRIAL_ENDED = 'trial-ended',
  WELCOME_EMAIL = 'welcome-email',
  FIRST_PAYMENT_EMAIL = 'first-payment-email',

  IMPORT_TASK = 'import-task',
  CONFLUENCE_API_IMPORT = 'confluence-api-import-task',
  APPLY_IMPORTED_USER_STATUS = 'apply-imported-user-status',
  EXPORT_TASK = 'export-task',

  SEARCH_INDEX_PAGE = 'search-index-page',
  SEARCH_INDEX_PAGES = 'search-index-pages',
  SEARCH_INDEX_COMMENT = 'search-index-comment',
  SEARCH_INDEX_COMMENTS = 'search-index-comments',
  SEARCH_INDEX_ATTACHMENT = 'search-index-attachment',
  SEARCH_INDEX_ATTACHMENTS = 'search-index-attachments',
  SEARCH_REMOVE_PAGE = 'search-remove-page',
  SEARCH_REMOVE_ASSET = 'search-remove-attachment',
  SEARCH_REMOVE_FACE = 'search-remove-comment',
  TYPESENSE_FLUSH = 'typesense-flush',

  PAGE_CREATED = 'page-created',
  PAGE_CONTENT_UPDATED = 'page-content-updated',
  PAGE_MOVED_TO_SPACE = 'page-moved-to-space',
  PAGE_UPDATED = 'page-updated',
  PAGE_SOFT_DELETED = 'page-soft-deleted',
  PAGE_RESTORED = 'page-restored',
  PAGE_DELETED = 'page-deleted',

  SPACE_CREATED = 'space-created',
  SPACE_UPDATED = 'space-updated',
  SPACE_DELETED = 'space-deleted',

  WORKSPACE_CREATED = 'workspace-created',
  WORKSPACE_SPACE_UPDATED = 'workspace-updated',
  WORKSPACE_DELETED = 'workspace-deleted',
  WORKSPACE_CREATE_EMBEDDINGS = 'workspace-create-embeddings',
  WORKSPACE_DELETE_EMBEDDINGS = 'workspace-delete-embeddings',
  WORKSPACE_RESET_EMBEDDINGS = 'workspace-reset-embeddings',

  GENERATE_PAGE_EMBEDDINGS = 'generate-page-embeddings',
  DELETE_PAGE_EMBEDDINGS = 'delete-page-embeddings',

  LEGACY_PAGE_HISTORY = 'page-history',
  PAGE_HISTORY = 'page-history-snapshot',

  COMMENT_NOTIFICATION = 'comment-notification',
  COMMENT_RESOLVED_NOTIFICATION = 'comment-resolved-notification',
  PAGE_MENTION_NOTIFICATION = 'page-mention-notification',
  PAGE_PERMISSION_GRANTED = 'page-permission-granted',
  PAGE_UPDATE_DIGEST = 'page-update-digest',
  PAGE_VERIFICATION_EXPIRING = 'page-verification-expiring',
  PAGE_VERIFICATION_EXPIRED = 'page-verification-expired',
  VERIFICATION_RECONCILE = 'verification-reconcile',
  PAGE_VERIFIED_NOTIFICATION = 'page-verified-notification',
  PAGE_APPROVAL_REQUESTED_NOTIFICATION = 'page-approval-requested-notification',
  PAGE_APPROVAL_REJECTED_NOTIFICATION = 'page-approval-rejected-notification',
  PAGE_VERIFICATION_INVALIDATED = 'page-verification-invalidated',

  AUDIT_LOG = 'audit-log',
  AUDIT_CLEANUP = 'audit-cleanup',

  SIEM_SWEEP = 'siem-sweep',
  SIEM_DELIVER = 'siem-deliver',

  PDF_EXPORT_TASK = 'pdf-export-task',
  PDF_EXPORT_CLEANUP = 'pdf-export-cleanup',

  INTEGRATION_TOKEN_REFRESH = 'integration-token-refresh',
  SLACK_EVENT = 'slack-event',
  SLACK_ASK = 'slack-ask',
  SLACK_NOTIFICATION = 'slack-notification',

  BASE_TYPE_CONVERSION = 'base-type-conversion',
  BASE_CELL_GC = 'base-cell-gc',
  BASE_DEFAULT_BACKFILL = 'base-default-backfill',
  BASE_FORMULA_RECOMPUTE = 'base-formula-recompute',
  BASE_FORMULA_REFRESH = 'base-formula-refresh',
  BASE_CSV_IMPORT = 'base-csv-import',
}
