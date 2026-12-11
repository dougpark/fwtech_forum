import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from 'drizzle-orm/sqlite-core';

// ==========================================
// AUTHENTICATION & USERS
// ==========================================

export const users = sqliteTable(
    'users',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        email: text('email').notNull(),
        fullName: text('full_name'),
        displayName: text('display_name'),
        bio: text('bio'),
        emailOnReply: integer('email_on_reply', { mode: 'boolean' }).notNull().default(true),
        emailOnMention: integer('email_on_mention', { mode: 'boolean' }).notNull().default(true),

        // Signing in only proves control of an email; membership is the approval gate for app content.
        isMember: integer('is_member', { mode: 'boolean' }).default(false),

        // Role flags. Owner implies Admin. Editor is an example staff role — rename/add roles for your domain.
        isOwner: integer('is_owner', { mode: 'boolean' }).default(false),
        isAdmin: integer('is_admin', { mode: 'boolean' }).default(false),
        isEditor: integer('is_editor', { mode: 'boolean' }).default(false),

        isSuspended: integer('is_suspended', { mode: 'boolean' }).default(false),
        lastLoginAt: integer('last_login_at', { mode: 'timestamp' }),

        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
        updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        uniqueIndex('idx_users_email_unique').on(table.email),
    ]
);

// Alternate sign-in emails (e.g. work + personal) that resolve to the same account.
export const userLoginEmails = sqliteTable(
    'user_login_emails',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        email: text('email').notNull(),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        uniqueIndex('idx_user_login_emails_email_unique').on(table.email),
        index('idx_user_login_emails_user').on(table.userId),
    ]
);

// Magic link + 6-digit code (15-min TTL). Both are hashed; consuming either invalidates both.
export const magicTokens = sqliteTable(
    'magic_tokens',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        email: text('email').notNull(),
        token: text('token').notNull(),
        codeHash: text('code_hash'),
        codeAttempts: integer('code_attempts').notNull().default(0),
        pendingFullName: text('pending_full_name'),
        pendingInviteCode: text('pending_invite_code'),
        expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        uniqueIndex('idx_magic_tokens_token_unique').on(table.token),
        index('idx_magic_tokens_email').on(table.email),
    ]
);

// Rolling sessions (30 days). id is the SHA-256 of the cookie value.
export const sessions = sqliteTable(
    'sessions',
    {
        id: text('id').primaryKey(),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
        userAgent: text('user_agent'),
        ipAddress: text('ip_address'),
        lastSeenAt: integer('last_seen_at', { mode: 'timestamp' }),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        index('idx_sessions_user').on(table.userId),
        index('idx_sessions_last_seen').on(table.lastSeenAt, table.userId),
    ]
);

export const accessRequests = sqliteTable(
    'access_requests',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        email: text('email').notNull(),
        fullName: text('full_name').notNull(),
        message: text('message'),
        status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
        reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
        reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
        notes: text('notes'),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        index('idx_access_requests_email').on(table.email),
        index('idx_access_requests_status').on(table.status),
    ]
);

export const magicLinkRateLimits = sqliteTable(
    'magic_link_rate_limits',
    {
        email: text('email').primaryKey(),
        minuteStartedAt: integer('minute_started_at', { mode: 'timestamp' }).notNull(),
        dailyStartedAt: integer('daily_started_at', { mode: 'timestamp' }).notNull(),
        dailyCount: integer('daily_count').notNull().default(0),
    }
);

export const rateLimits = sqliteTable(
    'rate_limits',
    {
        key: text('key').primaryKey(),
        windowStartedAt: integer('window_started_at', { mode: 'timestamp' }).notNull(),
        count: integer('count').notNull().default(0),
    }
);

export const inviteCodes = sqliteTable(
    'invite_codes',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        code: text('code').notNull(),
        label: text('label'),
        maxUses: integer('max_uses'),
        usesCount: integer('uses_count').notNull().default(0),
        expiresAt: integer('expires_at', { mode: 'timestamp' }),
        isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
        createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        uniqueIndex('idx_invite_codes_code_unique').on(table.code),
    ]
);

export const inviteCodeRedemptions = sqliteTable(
    'invite_code_redemptions',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        inviteCodeId: integer('invite_code_id')
            .notNull()
            .references(() => inviteCodes.id, { onDelete: 'cascade' }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        redeemedAt: integer('redeemed_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        uniqueIndex('idx_invite_code_redemptions_code_user_unique').on(table.inviteCodeId, table.userId),
        index('idx_invite_code_redemptions_code').on(table.inviteCodeId),
        index('idx_invite_code_redemptions_user').on(table.userId),
    ]
);

export const notices = sqliteTable(
    'notices',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        title: text('title').notNull(),
        bodyMarkdown: text('body_markdown').notNull(),
        isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
        isPublished: integer('is_published', { mode: 'boolean' }).notNull().default(true),
        expiresAt: integer('expires_at', { mode: 'timestamp' }),
        authorUserId: integer('author_user_id').references(() => users.id, { onDelete: 'set null' }),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
        updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        index('idx_notices_published_pinned').on(table.isPublished, table.isPinned, table.createdAt),
    ]
);

// ==========================================
// FORUM
// ==========================================

export const categories = sqliteTable(
    'categories',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        slug: text('slug').notNull(),
        name: text('name').notNull(),
        description: text('description'),
        icon: text('icon').notNull().default('message-square'),
        colorToken: text('color_token').notNull().default('accent'),
        sortOrder: integer('sort_order').notNull().default(0),
        isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        uniqueIndex('idx_categories_slug_unique').on(table.slug),
        index('idx_categories_sort').on(table.isArchived, table.sortOrder),
    ]
);

export const topics = sqliteTable(
    'topics',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        categoryId: integer('category_id')
            .notNull()
            .references(() => categories.id, { onDelete: 'restrict' }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        title: text('title').notNull(),
        bodyPreview: text('body_preview').notNull().default(''),
        isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
        isPinnedGlobal: integer('is_pinned_global', { mode: 'boolean' }).notNull().default(false),
        isLocked: integer('is_locked', { mode: 'boolean' }).notNull().default(false),
        isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
        replyCount: integer('reply_count').notNull().default(0),
        likeCount: integer('like_count').notNull().default(0),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
        lastPostAt: integer('last_post_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        index('idx_topics_category_last_post').on(table.categoryId, table.isHidden, table.isPinned, table.lastPostAt),
        index('idx_topics_last_post').on(table.isHidden, table.isPinned, table.lastPostAt),
        index('idx_topics_user').on(table.userId),
    ]
);

export const posts = sqliteTable(
    'posts',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        topicId: integer('topic_id')
            .notNull()
            .references(() => topics.id, { onDelete: 'cascade' }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        bodyMarkdown: text('body_markdown').notNull(),
        imageKey: text('image_key'),
        isOpeningPost: integer('is_opening_post', { mode: 'boolean' }).notNull().default(false),
        isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
        updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        index('idx_posts_topic_created').on(table.topicId, table.createdAt),
        index('idx_posts_user').on(table.userId),
    ]
);

export const postLikes = sqliteTable(
    'post_likes',
    {
        postId: integer('post_id')
            .notNull()
            .references(() => posts.id, { onDelete: 'cascade' }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        primaryKey({ columns: [table.postId, table.userId] }),
        index('idx_post_likes_user').on(table.userId),
    ]
);

export const topicReads = sqliteTable(
    'topic_reads',
    {
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        topicId: integer('topic_id')
            .notNull()
            .references(() => topics.id, { onDelete: 'cascade' }),
        lastReadAt: integer('last_read_at', { mode: 'timestamp' }).notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.userId, table.topicId] }),
        index('idx_topic_reads_topic').on(table.topicId),
    ]
);

export const postMentions = sqliteTable(
    'post_mentions',
    {
        postId: integer('post_id')
            .notNull()
            .references(() => posts.id, { onDelete: 'cascade' }),
        mentionedUserId: integer('mentioned_user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        primaryKey({ columns: [table.postId, table.mentionedUserId] }),
        index('idx_post_mentions_user').on(table.mentionedUserId),
    ]
);

export const notifications = sqliteTable(
    'notifications',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
        type: text('type', { enum: ['reply', 'mention', 'like'] }).notNull(),
        topicId: integer('topic_id').references(() => topics.id, { onDelete: 'cascade' }),
        postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
        isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        index('idx_notifications_user_read').on(table.userId, table.isRead, table.createdAt),
    ]
);

// ==========================================
// AUDIT & SETTINGS
// ==========================================

export const ACTIVITY_LOG_CATEGORIES = ['access_control', 'access_request', 'user_management', 'settings', 'invite_codes', 'notices', 'forum'] as const;

export const activityLogs = sqliteTable(
    'activity_logs',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
        targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
        category: text('category', { enum: ACTIVITY_LOG_CATEGORIES }).notNull(),
        action: text('action').notNull(),
        details: text('details'),
        createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
    },
    (table) => [
        index('idx_activity_logs_category').on(table.category, table.createdAt),
        index('idx_activity_logs_target').on(table.targetUserId),
    ]
);

// Key/value store (JSON values) so new settings don't need a migration. Editable keys are whitelisted server-side.
export const settings = sqliteTable(
    'settings',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        key: text('key').notNull(),
        value: text('value', { mode: 'json' }).notNull(),
        updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
        updatedByUserId: integer('updated_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    },
    (table) => [
        uniqueIndex('idx_settings_key_unique').on(table.key),
    ]
);
