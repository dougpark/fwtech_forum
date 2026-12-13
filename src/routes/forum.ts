import { Hono } from 'hono';
import { and, asc, desc, eq, inArray, like, or, sql } from 'drizzle-orm';
import { categories, notifications, postLikes, postMentions, posts, topicReads, topics, users } from '../db/schema';
import { getDb, logActivity, mailContext, parseId, type DB } from '../lib/context';
import { logEmailFailure, sendForumNotificationEmail, type MailContext } from '../lib/email';
import { extractMentionedUserIds, stripMentionTokens } from '../lib/mentions';
import { checkRateLimit } from '../lib/rate-limit';
import { isEditor, requireAuth, requireMember, type AppEnv } from '../middleware/auth';

const forumRoutes = new Hono<AppEnv>();
const memberOnly = [requireAuth(), requireMember()] as const;

const PAGE_SIZE = 25;

export function makeExcerpt(markdown: string, maxLength = 150): string {
    const plain = stripMentionTokens(markdown)
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^\s*[-*+]\s+/gm, '• ')
        .replace(/[`*_~>#]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (plain.length <= maxLength) return plain;
    return `${plain.slice(0, maxLength - 1).trimEnd()}…`;
}

function memberDisplayName(row: { displayName?: string | null; fullName?: string | null }): string {
    return row.displayName || row.fullName || 'Member';
}

function isValidImageKey(key: string | null | undefined): boolean {
    if (!key) return true;
    return key.startsWith('forum/') && !key.includes('..') && !key.includes('\\') && key.length <= 200;
}

export async function listForumCategories(db: DB) {
    const [catRows, counts] = await Promise.all([
        db.select().from(categories)
            .where(eq(categories.isArchived, false))
            .orderBy(asc(categories.sortOrder), asc(categories.id))
            .all(),
        db.select({
            categoryId: topics.categoryId,
            count: sql<number>`count(*)`,
        }).from(topics)
            .where(eq(topics.isHidden, false))
            .groupBy(topics.categoryId)
            .all(),
    ]);

    const countMap = new Map(counts.map((c) => [c.categoryId, Number(c.count)]));
    const items = catRows.map((cat) => ({
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        icon: cat.icon,
        colorToken: cat.colorToken,
        sortOrder: cat.sortOrder,
        topicCount: countMap.get(cat.id) ?? 0,
    }));
    const totalTopics = items.reduce((sum, item) => sum + item.topicCount, 0);
    return { categories: items, totalTopics };
}

export async function listForumTopics(
    db: DB,
    userId: number,
    options: {
        categorySlug?: string;
        tab?: 'latest' | 'top' | 'unread';
        sort?: 'activity' | 'newest' | 'likes';
        page?: number;
        includeHidden?: boolean;
    } = {},
) {
    const page = Math.max(1, options.page ?? 1);
    const conditions = [];
    if (!options.includeHidden) conditions.push(eq(topics.isHidden, false));

    if (options.categorySlug) {
        const cat = await db.select({ id: categories.id }).from(categories)
            .where(eq(categories.slug, options.categorySlug)).get();
        if (!cat) return { topics: [], page, hasMore: false };
        conditions.push(eq(topics.categoryId, cat.id));
    }

    const sortMode = options.tab === 'top' ? 'likes' : (options.sort ?? 'activity');
    // Global pins float to the top of All Discussions and their category; category pins only float inside their category.
    const pinOrder = options.categorySlug
        ? [desc(topics.isPinnedGlobal), desc(topics.isPinned)]
        : [desc(topics.isPinnedGlobal)];
    const orderBy = sortMode === 'likes'
        ? [...pinOrder, desc(topics.likeCount), desc(topics.lastPostAt)]
        : sortMode === 'newest'
            ? [...pinOrder, desc(topics.createdAt)]
            : [...pinOrder, desc(topics.lastPostAt)];

    const rows = await db
        .select({
            id: topics.id,
            title: topics.title,
            bodyPreview: topics.bodyPreview,
            categoryId: topics.categoryId,
            categorySlug: categories.slug,
            categoryName: categories.name,
            categoryColor: categories.colorToken,
            authorId: topics.userId,
            authorDisplayName: users.displayName,
            authorFullName: users.fullName,
            isPinned: topics.isPinned,
            isPinnedGlobal: topics.isPinnedGlobal,
            isLocked: topics.isLocked,
            isHidden: topics.isHidden,
            replyCount: topics.replyCount,
            likeCount: topics.likeCount,
            createdAt: topics.createdAt,
            lastPostAt: topics.lastPostAt,
        })
        .from(topics)
        .innerJoin(categories, eq(topics.categoryId, categories.id))
        .innerJoin(users, eq(topics.userId, users.id))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(...orderBy)
        .all();

    const topicIds = rows.map((r) => r.id);
    const reads = topicIds.length
        ? await db.select().from(topicReads)
            .where(and(eq(topicReads.userId, userId), inArray(topicReads.topicId, topicIds)))
            .all()
        : [];
    const readMap = new Map(reads.map((r) => [r.topicId, r.lastReadAt.getTime()]));

    let mapped = rows.map((row) => {
        const lastReadMs = readMap.get(row.id);
        const lastPostMs = (row.lastPostAt ?? row.createdAt)?.getTime() ?? 0;
        const isUnread = lastReadMs === undefined || lastPostMs > lastReadMs;
        return {
            id: row.id,
            title: row.title,
            bodyPreview: row.bodyPreview,
            categoryId: row.categoryId,
            categorySlug: row.categorySlug,
            categoryName: row.categoryName,
            categoryColor: row.categoryColor,
            authorId: row.authorId,
            authorName: memberDisplayName({ displayName: row.authorDisplayName, fullName: row.authorFullName }),
            isPinned: Boolean(row.isPinned),
            isPinnedGlobal: Boolean(row.isPinnedGlobal),
            isLocked: Boolean(row.isLocked),
            isHidden: Boolean(row.isHidden),
            replyCount: row.replyCount,
            likeCount: row.likeCount,
            isUnread,
            createdAt: row.createdAt,
            lastPostAt: row.lastPostAt,
        };
    });

    if (options.tab === 'unread') {
        mapped = mapped.filter((item) => item.isUnread);
    }

    const start = (page - 1) * PAGE_SIZE;
    const slice = mapped.slice(start, start + PAGE_SIZE);
    return {
        topics: slice,
        page,
        hasMore: start + PAGE_SIZE < mapped.length,
    };
}

export async function createForumTopic(
    db: DB,
    userId: number,
    input: { categoryId: number; title: string; bodyMarkdown: string; imageKey?: string | null },
) {
    const now = new Date();
    const bodyPreview = makeExcerpt(input.bodyMarkdown);
    const [topic] = await db.insert(topics).values({
        categoryId: input.categoryId,
        userId,
        title: input.title,
        bodyPreview,
        isPinned: false,
        isLocked: false,
        isHidden: false,
        replyCount: 0,
        likeCount: 0,
        createdAt: now,
        lastPostAt: now,
    }).returning();

    const [openingPost] = await db.insert(posts).values({
        topicId: topic!.id,
        userId,
        bodyMarkdown: input.bodyMarkdown,
        imageKey: input.imageKey ?? null,
        isOpeningPost: true,
        isHidden: false,
        createdAt: now,
        updatedAt: now,
    }).returning();

    await db.insert(topicReads).values({
        userId,
        topicId: topic!.id,
        lastReadAt: now,
    }).onConflictDoUpdate({
        target: [topicReads.userId, topicReads.topicId],
        set: { lastReadAt: now },
    });

    return { topic: topic!, openingPost: openingPost! };
}

export async function getForumTopic(
    db: DB,
    topicId: number,
    viewer: { id: number; canModerate: boolean },
) {
    const topicRow = await db
        .select({
            id: topics.id,
            title: topics.title,
            categoryId: topics.categoryId,
            categorySlug: categories.slug,
            categoryName: categories.name,
            categoryColor: categories.colorToken,
            authorId: topics.userId,
            authorDisplayName: users.displayName,
            authorFullName: users.fullName,
            isPinned: topics.isPinned,
            isPinnedGlobal: topics.isPinnedGlobal,
            isLocked: topics.isLocked,
            isHidden: topics.isHidden,
            replyCount: topics.replyCount,
            likeCount: topics.likeCount,
            createdAt: topics.createdAt,
            lastPostAt: topics.lastPostAt,
        })
        .from(topics)
        .innerJoin(categories, eq(topics.categoryId, categories.id))
        .innerJoin(users, eq(topics.userId, users.id))
        .where(eq(topics.id, topicId))
        .get();

    if (!topicRow || (topicRow.isHidden && !viewer.canModerate)) return null;

    const postRows = await db
        .select({
            id: posts.id,
            topicId: posts.topicId,
            authorId: posts.userId,
            authorDisplayName: users.displayName,
            authorFullName: users.fullName,
            bodyMarkdown: posts.bodyMarkdown,
            imageKey: posts.imageKey,
            isOpeningPost: posts.isOpeningPost,
            isHidden: posts.isHidden,
            createdAt: posts.createdAt,
            updatedAt: posts.updatedAt,
        })
        .from(posts)
        .innerJoin(users, eq(posts.userId, users.id))
        .where(viewer.canModerate ? eq(posts.topicId, topicId) : and(eq(posts.topicId, topicId), eq(posts.isHidden, false)))
        .orderBy(asc(posts.createdAt), asc(posts.id))
        .all();

    const postIds = postRows.map((p) => p.id);
    const [likeCounts, myLikes] = postIds.length
        ? await Promise.all([
            db.select({ postId: postLikes.postId, count: sql<number>`count(*)` })
                .from(postLikes)
                .where(inArray(postLikes.postId, postIds))
                .groupBy(postLikes.postId)
                .all(),
            db.select({ postId: postLikes.postId })
                .from(postLikes)
                .where(and(inArray(postLikes.postId, postIds), eq(postLikes.userId, viewer.id)))
                .all(),
        ])
        : [[], []];

    const likeCountMap = new Map(likeCounts.map((l) => [l.postId, Number(l.count)]));
    const myLikeSet = new Set(myLikes.map((l) => l.postId));

    const now = new Date();
    await db.insert(topicReads).values({
        userId: viewer.id,
        topicId,
        lastReadAt: now,
    }).onConflictDoUpdate({
        target: [topicReads.userId, topicReads.topicId],
        set: { lastReadAt: now },
    });

    return {
        topic: {
            id: topicRow.id,
            title: topicRow.title,
            categoryId: topicRow.categoryId,
            categorySlug: topicRow.categorySlug,
            categoryName: topicRow.categoryName,
            categoryColor: topicRow.categoryColor,
            authorId: topicRow.authorId,
            authorName: memberDisplayName({ displayName: topicRow.authorDisplayName, fullName: topicRow.authorFullName }),
            isPinned: Boolean(topicRow.isPinned),
            isPinnedGlobal: Boolean(topicRow.isPinnedGlobal),
            isLocked: Boolean(topicRow.isLocked),
            isHidden: Boolean(topicRow.isHidden),
            replyCount: topicRow.replyCount,
            likeCount: topicRow.likeCount,
            createdAt: topicRow.createdAt,
            lastPostAt: topicRow.lastPostAt,
            canModerate: viewer.canModerate,
        },
        posts: postRows.map((p) => ({
            id: p.id,
            topicId: p.topicId,
            authorId: p.authorId,
            authorName: memberDisplayName({ displayName: p.authorDisplayName, fullName: p.authorFullName }),
            bodyMarkdown: p.bodyMarkdown,
            imageUrl: p.imageKey ? `/api/media/${p.imageKey}` : null,
            imageKey: p.imageKey,
            isOpeningPost: Boolean(p.isOpeningPost),
            isHidden: Boolean(p.isHidden),
            likeCount: likeCountMap.get(p.id) ?? 0,
            likedByMe: myLikeSet.has(p.id),
            canEdit: viewer.canModerate || p.authorId === viewer.id,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
        })),
    };
}

export async function createForumReply(
    db: DB,
    topicId: number,
    userId: number,
    input: { bodyMarkdown: string; imageKey?: string | null },
) {
    const now = new Date();
    const [reply] = await db.insert(posts).values({
        topicId,
        userId,
        bodyMarkdown: input.bodyMarkdown,
        imageKey: input.imageKey ?? null,
        isOpeningPost: false,
        isHidden: false,
        createdAt: now,
        updatedAt: now,
    }).returning();

    await db.update(topics).set({
        replyCount: sql`${topics.replyCount} + 1`,
        lastPostAt: now,
    }).where(eq(topics.id, topicId));

    await db.insert(topicReads).values({
        userId,
        topicId,
        lastReadAt: now,
    }).onConflictDoUpdate({
        target: [topicReads.userId, topicReads.topicId],
        set: { lastReadAt: now },
    });

    return reply!;
}

export async function togglePostLike(db: DB, postId: number, userId: number) {
    const post = await db.select({ id: posts.id, topicId: posts.topicId, isHidden: posts.isHidden })
        .from(posts).where(eq(posts.id, postId)).get();
    if (!post || post.isHidden) return null;

    const existing = await db.select({ postId: postLikes.postId })
        .from(postLikes)
        .where(and(eq(postLikes.postId, postId), eq(postLikes.userId, userId)))
        .get();

    let liked: boolean;
    if (existing) {
        await db.delete(postLikes).where(and(eq(postLikes.postId, postId), eq(postLikes.userId, userId)));
        liked = false;
    } else {
        await db.insert(postLikes).values({ postId, userId, createdAt: new Date() }).onConflictDoNothing();
        liked = true;
    }

    const [postCountRow, topicCountRow] = await Promise.all([
        db.select({ count: sql<number>`count(*)` }).from(postLikes).where(eq(postLikes.postId, postId)).get(),
        db.select({ count: sql<number>`count(*)` })
            .from(postLikes)
            .innerJoin(posts, eq(postLikes.postId, posts.id))
            .where(and(eq(posts.topicId, post.topicId), eq(posts.isHidden, false)))
            .get(),
    ]);

    const postLikeCount = Number(postCountRow?.count ?? 0);
    const topicLikeCount = Number(topicCountRow?.count ?? 0);
    await db.update(topics).set({ likeCount: topicLikeCount }).where(eq(topics.id, post.topicId));

    return { liked, postLikeCount, topicLikeCount };
}

export async function processPostMentionsAndNotifications(
    db: DB,
    params: {
        postId: number;
        topicId: number;
        topicTitle: string;
        topicAuthorId: number;
        actorId: number;
        actorName: string;
        bodyMarkdown: string;
        isReply: boolean;
        mailCtx?: MailContext | null;
    },
) {
    const mentionedIds = extractMentionedUserIds(params.bodyMarkdown).filter((id) => id !== params.actorId);
    const notifiedIds = new Set<number>();

    if (mentionedIds.length) {
        const validMembers = await db
            .select({
                id: users.id,
                email: users.email,
                isMember: users.isMember,
                isOwner: users.isOwner,
                isAdmin: users.isAdmin,
                isEditor: users.isEditor,
                isSuspended: users.isSuspended,
                emailOnMention: users.emailOnMention,
            })
            .from(users)
            .where(inArray(users.id, mentionedIds))
            .all();

        for (const member of validMembers) {
            const isActiveMember = !member.isSuspended && Boolean(member.isMember || member.isOwner || member.isAdmin || member.isEditor);
            if (!isActiveMember) continue;

            await db.insert(postMentions)
                .values({ postId: params.postId, mentionedUserId: member.id, createdAt: new Date() })
                .onConflictDoNothing();
            await db.insert(notifications).values({
                userId: member.id,
                actorUserId: params.actorId,
                type: 'mention',
                topicId: params.topicId,
                postId: params.postId,
                isRead: false,
                createdAt: new Date(),
            });
            notifiedIds.add(member.id);

            if (params.mailCtx && member.emailOnMention) {
                try {
                    await sendForumNotificationEmail(params.mailCtx, member.email, {
                        actorName: params.actorName,
                        type: 'mention',
                        topicTitle: params.topicTitle,
                        topicId: params.topicId,
                    });
                } catch (err) {
                    logEmailFailure('Forum mention notification email failed', err, member.email);
                }
            }
        }
    }

    if (params.isReply && params.topicAuthorId !== params.actorId && !notifiedIds.has(params.topicAuthorId)) {
        const topicAuthor = await db
            .select({ id: users.id, email: users.email, isSuspended: users.isSuspended, emailOnReply: users.emailOnReply })
            .from(users)
            .where(eq(users.id, params.topicAuthorId))
            .get();

        if (topicAuthor && !topicAuthor.isSuspended) {
            await db.insert(notifications).values({
                userId: topicAuthor.id,
                actorUserId: params.actorId,
                type: 'reply',
                topicId: params.topicId,
                postId: params.postId,
                isRead: false,
                createdAt: new Date(),
            });

            if (params.mailCtx && topicAuthor.emailOnReply) {
                try {
                    await sendForumNotificationEmail(params.mailCtx, topicAuthor.email, {
                        actorName: params.actorName,
                        type: 'reply',
                        topicTitle: params.topicTitle,
                        topicId: params.topicId,
                    });
                } catch (err) {
                    logEmailFailure('Forum reply notification email failed', err, topicAuthor.email);
                }
            }
        }
    }
}

export async function searchForum(db: DB, rawQuery: string, categorySlug?: string) {
    const q = rawQuery.trim();
    if (!q) return { topics: [], members: [] };
    const term = `%${q}%`;

    const matchingPostTopicRows = await db
        .select({ topicId: posts.topicId })
        .from(posts)
        .where(and(eq(posts.isHidden, false), like(posts.bodyMarkdown, term)))
        .limit(100)
        .all();
    const postTopicIds = [...new Set(matchingPostTopicRows.map((r) => r.topicId))];

    const topicConditions = [
        eq(topics.isHidden, false),
        postTopicIds.length
            ? or(like(topics.title, term), inArray(topics.id, postTopicIds))
            : like(topics.title, term),
    ];

    if (categorySlug) {
        const cat = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, categorySlug)).get();
        if (!cat) return { topics: [], members: [] };
        topicConditions.push(eq(topics.categoryId, cat.id));
    }

    const [topicRows, memberRows] = await Promise.all([
        db.select({
            id: topics.id,
            title: topics.title,
            bodyPreview: topics.bodyPreview,
            categorySlug: categories.slug,
            categoryName: categories.name,
            categoryColor: categories.colorToken,
            authorId: topics.userId,
            authorDisplayName: users.displayName,
            authorFullName: users.fullName,
            isPinned: topics.isPinned,
            isLocked: topics.isLocked,
            replyCount: topics.replyCount,
            likeCount: topics.likeCount,
            lastPostAt: topics.lastPostAt,
            createdAt: topics.createdAt,
        })
            .from(topics)
            .innerJoin(categories, eq(topics.categoryId, categories.id))
            .innerJoin(users, eq(topics.userId, users.id))
            .where(and(...topicConditions))
            .orderBy(desc(topics.lastPostAt))
            .limit(30)
            .all(),
        // Search approved, non-suspended members by displayName/fullName ONLY (never email).
        db.select({
            id: users.id,
            displayName: users.displayName,
            fullName: users.fullName,
            bio: users.bio,
            createdAt: users.createdAt,
        })
            .from(users)
            .where(and(
                eq(users.isSuspended, false),
                or(eq(users.isMember, true), eq(users.isOwner, true), eq(users.isAdmin, true), eq(users.isEditor, true)),
                or(like(users.displayName, term), like(users.fullName, term)),
            ))
            .orderBy(asc(users.displayName))
            .limit(10)
            .all(),
    ]);

    return {
        topics: topicRows.map((row) => ({
            id: row.id,
            title: row.title,
            bodyPreview: row.bodyPreview,
            categorySlug: row.categorySlug,
            categoryName: row.categoryName,
            categoryColor: row.categoryColor,
            authorId: row.authorId,
            authorName: memberDisplayName({ displayName: row.authorDisplayName, fullName: row.authorFullName }),
            isPinned: Boolean(row.isPinned),
            isLocked: Boolean(row.isLocked),
            replyCount: row.replyCount,
            likeCount: row.likeCount,
            createdAt: row.createdAt,
            lastPostAt: row.lastPostAt,
        })),
        members: memberRows.map((m) => ({
            id: m.id,
            displayName: memberDisplayName(m),
            bio: m.bio ?? null,
            createdAt: m.createdAt,
        })),
    };
}

export async function getMemberProfile(db: DB, memberId: number) {
    const member = await db
        .select({
            id: users.id,
            displayName: users.displayName,
            fullName: users.fullName,
            bio: users.bio,
            isMember: users.isMember,
            isOwner: users.isOwner,
            isAdmin: users.isAdmin,
            isEditor: users.isEditor,
            isSuspended: users.isSuspended,
            createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, memberId))
        .get();

    const isActiveMember = member && !member.isSuspended && Boolean(member.isMember || member.isOwner || member.isAdmin || member.isEditor);
    if (!isActiveMember) return null;

    const [topicCountRow, replyCountRow, recentTopics, recentReplies] = await Promise.all([
        db.select({ count: sql<number>`count(*)` }).from(topics)
            .where(and(eq(topics.userId, memberId), eq(topics.isHidden, false))).get(),
        db.select({ count: sql<number>`count(*)` }).from(posts)
            .where(and(eq(posts.userId, memberId), eq(posts.isOpeningPost, false), eq(posts.isHidden, false))).get(),
        db.select({
            id: topics.id,
            title: topics.title,
            categoryName: categories.name,
            categoryColor: categories.colorToken,
            replyCount: topics.replyCount,
            likeCount: topics.likeCount,
            createdAt: topics.createdAt,
        })
            .from(topics)
            .innerJoin(categories, eq(topics.categoryId, categories.id))
            .where(and(eq(topics.userId, memberId), eq(topics.isHidden, false)))
            .orderBy(desc(topics.createdAt))
            .limit(10)
            .all(),
        db.select({
            id: posts.id,
            topicId: posts.topicId,
            topicTitle: topics.title,
            bodyMarkdown: posts.bodyMarkdown,
            createdAt: posts.createdAt,
        })
            .from(posts)
            .innerJoin(topics, eq(posts.topicId, topics.id))
            .where(and(
                eq(posts.userId, memberId),
                eq(posts.isOpeningPost, false),
                eq(posts.isHidden, false),
                eq(topics.isHidden, false),
            ))
            .orderBy(desc(posts.createdAt))
            .limit(10)
            .all(),
    ]);

    return {
        member: {
            id: member.id,
            displayName: memberDisplayName(member),
            bio: member.bio ?? null,
            createdAt: member.createdAt,
            topicCount: Number(topicCountRow?.count ?? 0),
            replyCount: Number(replyCountRow?.count ?? 0),
        },
        recentTopics,
        recentReplies: recentReplies.map((r) => ({
            id: r.id,
            topicId: r.topicId,
            topicTitle: r.topicTitle,
            excerpt: makeExcerpt(r.bodyMarkdown, 140),
            createdAt: r.createdAt,
        })),
    };
}

forumRoutes.get('/forum/search', ...memberOnly, async (c) => {
    const q = c.req.query('q') ?? '';
    const categorySlug = c.req.query('category')?.trim() || undefined;
    return c.json(await searchForum(getDb(c), q, categorySlug));
});

forumRoutes.get('/forum/members/search', ...memberOnly, async (c) => {
    const q = (c.req.query('q') ?? '').trim();
    const db = getDb(c);
    const term = `%${q}%`;
    const rows = await db
        .select({ id: users.id, displayName: users.displayName, fullName: users.fullName })
        .from(users)
        .where(and(
            eq(users.isSuspended, false),
            or(eq(users.isMember, true), eq(users.isOwner, true), eq(users.isAdmin, true), eq(users.isEditor, true)),
            q ? or(like(users.displayName, term), like(users.fullName, term)) : undefined,
        ))
        .orderBy(asc(users.displayName))
        .limit(8)
        .all();

    return c.json(rows.map((r) => ({ id: r.id, displayName: memberDisplayName(r) })));
});

forumRoutes.get('/forum/members/:id', ...memberOnly, async (c) => {
    const memberId = parseId(c.req.param('id'));
    if (!memberId) return c.json({ error: 'Invalid member ID.' }, 400);
    const profile = await getMemberProfile(getDb(c), memberId);
    if (!profile) return c.json({ error: 'Member not found.' }, 404);
    return c.json(profile);
});

forumRoutes.get('/forum/categories', ...memberOnly, async (c) => {
    return c.json(await listForumCategories(getDb(c)));
});

forumRoutes.get('/forum/topics', ...memberOnly, async (c) => {
    const user = c.get('user');
    const categorySlug = c.req.query('category')?.trim() || undefined;
    const rawTab = c.req.query('tab');
    const tab = rawTab === 'top' || rawTab === 'unread' ? rawTab : 'latest';
    const rawSort = c.req.query('sort');
    const sort = rawSort === 'newest' || rawSort === 'likes' ? rawSort : 'activity';
    const page = Number(c.req.query('page')) || 1;

    return c.json(await listForumTopics(getDb(c), user.id, { categorySlug, tab, sort, page }));
});

forumRoutes.post('/forum/topics', ...memberOnly, async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    const limit = await checkRateLimit(db, `forum_topic:${user.id}`, { max: 5, windowMs: 10 * 60_000 });
    if (!limit.allowed) {
        c.header('Retry-After', String(limit.retryAfterSeconds));
        return c.json({ error: 'You are posting new topics a bit too quickly. Please wait a few minutes and try again.' }, 429);
    }
    const body = await c.req.json<{
        categoryId?: number;
        title?: string;
        bodyMarkdown?: string;
        imageKey?: string | null;
    }>().catch(() => ({} as {
        categoryId?: number;
        title?: string;
        bodyMarkdown?: string;
        imageKey?: string | null;
    }));

    const categoryId = Number(body.categoryId);
    const title = body.title?.trim().slice(0, 160) ?? '';
    const bodyMarkdown = body.bodyMarkdown?.trim().slice(0, 20_000) ?? '';
    const imageKey = body.imageKey?.trim() || null;

    if (!Number.isInteger(categoryId) || categoryId <= 0) return c.json({ error: 'Please choose a category.' }, 400);
    if (title.length < 3) return c.json({ error: 'Title must be at least 3 characters.' }, 400);
    if (!bodyMarkdown) return c.json({ error: 'Please write a message for your topic.' }, 400);
    if (!isValidImageKey(imageKey)) return c.json({ error: 'Invalid image attachment.' }, 400);

    const cat = await db.select({ id: categories.id, isArchived: categories.isArchived })
        .from(categories).where(eq(categories.id, categoryId)).get();
    if (!cat || cat.isArchived) return c.json({ error: 'Selected category is not available.' }, 400);

    const { topic, openingPost } = await createForumTopic(db, user.id, { categoryId, title, bodyMarkdown, imageKey });
    const ctx = await mailContext(c, db).catch(() => null);
    await processPostMentionsAndNotifications(db, {
        postId: openingPost.id,
        topicId: topic.id,
        topicTitle: topic.title,
        topicAuthorId: user.id,
        actorId: user.id,
        actorName: memberDisplayName(user),
        bodyMarkdown,
        isReply: false,
        mailCtx: ctx,
    });
    return c.json({ id: topic.id }, 201);
});

forumRoutes.get('/forum/topics/:id', ...memberOnly, async (c) => {
    const topicId = parseId(c.req.param('id'));
    if (!topicId) return c.json({ error: 'Invalid topic ID.' }, 400);

    const user = c.get('user');
    const detail = await getForumTopic(getDb(c), topicId, { id: user.id, canModerate: isEditor(user) });
    if (!detail) return c.json({ error: 'Topic not found.' }, 404);
    return c.json(detail);
});

forumRoutes.post('/forum/topics/:id/replies', ...memberOnly, async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    const limit = await checkRateLimit(db, `forum_reply:${user.id}`, { max: 15, windowMs: 10 * 60_000 });
    if (!limit.allowed) {
        c.header('Retry-After', String(limit.retryAfterSeconds));
        return c.json({ error: 'You are posting replies a bit too quickly. Please wait a minute and try again.' }, 429);
    }
    const topicId = parseId(c.req.param('id'));
    if (!topicId) return c.json({ error: 'Invalid topic ID.' }, 400);

    const topic = await db.select().from(topics).where(eq(topics.id, topicId)).get();
    if (!topic || topic.isHidden) return c.json({ error: 'Topic not found.' }, 404);
    if (topic.isLocked && !isEditor(user)) {
        return c.json({ error: 'This discussion is locked and no longer accepting replies.' }, 403);
    }

    const body = await c.req.json<{ bodyMarkdown?: string; imageKey?: string | null }>()
        .catch(() => ({} as { bodyMarkdown?: string; imageKey?: string | null }));
    const bodyMarkdown = body.bodyMarkdown?.trim().slice(0, 20_000) ?? '';
    const imageKey = body.imageKey?.trim() || null;
    if (!bodyMarkdown) return c.json({ error: 'Please write a reply before posting.' }, 400);
    if (!isValidImageKey(imageKey)) return c.json({ error: 'Invalid image attachment.' }, 400);

    const reply = await createForumReply(db, topicId, user.id, { bodyMarkdown, imageKey });
    const ctx = await mailContext(c, db).catch(() => null);
    await processPostMentionsAndNotifications(db, {
        postId: reply.id,
        topicId,
        topicTitle: topic.title,
        topicAuthorId: topic.userId,
        actorId: user.id,
        actorName: memberDisplayName(user),
        bodyMarkdown,
        isReply: true,
        mailCtx: ctx,
    });
    return c.json({
        id: reply.id,
        topicId: reply.topicId,
        authorId: user.id,
        authorName: memberDisplayName(user),
        bodyMarkdown: reply.bodyMarkdown,
        imageUrl: reply.imageKey ? `/api/media/${reply.imageKey}` : null,
        imageKey: reply.imageKey,
        isOpeningPost: false,
        isHidden: false,
        likeCount: 0,
        likedByMe: false,
        canEdit: true,
        createdAt: reply.createdAt,
        updatedAt: reply.updatedAt,
    }, 201);
});

forumRoutes.put('/forum/posts/:id', ...memberOnly, async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    const postId = parseId(c.req.param('id'));
    if (!postId) return c.json({ error: 'Invalid post ID.' }, 400);

    const post = await db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post || (post.isHidden && !isEditor(user))) return c.json({ error: 'Post not found.' }, 404);
    if (post.userId !== user.id && !isEditor(user)) return c.json({ error: 'Forbidden' }, 403);

    const body = await c.req.json<{ bodyMarkdown?: string; title?: string }>()
        .catch(() => ({} as { bodyMarkdown?: string; title?: string }));
    const bodyMarkdown = body.bodyMarkdown?.trim().slice(0, 20_000) ?? '';
    if (!bodyMarkdown) return c.json({ error: 'Post content cannot be empty.' }, 400);

    const now = new Date();
    await db.update(posts).set({ bodyMarkdown, updatedAt: now }).where(eq(posts.id, postId));

    if (post.isOpeningPost) {
        const topicUpdates: Partial<typeof topics.$inferInsert> = { bodyPreview: makeExcerpt(bodyMarkdown) };
        if (body.title !== undefined) {
            const title = body.title.trim().slice(0, 160);
            if (title.length < 3) return c.json({ error: 'Title must be at least 3 characters.' }, 400);
            topicUpdates.title = title;
        }
        await db.update(topics).set(topicUpdates).where(eq(topics.id, post.topicId));
    }

    if (post.userId !== user.id) {
        await logActivity(db, {
            category: 'forum',
            action: 'moderate_edit_post',
            actorUserId: user.id,
            targetUserId: post.userId,
            details: { postId, topicId: post.topicId },
        });
    }

    return c.json({ id: postId, bodyMarkdown, updatedAt: now });
});

export function extractMediaKeysFromPost(post: { imageKey?: string | null; bodyMarkdown: string }): string[] {
    const keys = new Set<string>();
    if (post.imageKey && isValidImageKey(post.imageKey)) keys.add(post.imageKey);

    const mediaRe = /\/api\/media\/(forum\/[^\s)"'<>?#]+)/g;
    let match: RegExpExecArray | null;
    while ((match = mediaRe.exec(post.bodyMarkdown)) !== null) {
        let key = match[1]!;
        try {
            key = decodeURIComponent(key);
        } catch {
            // Keep raw segment if it contains a literal '%'
        }
        if (isValidImageKey(key)) keys.add(key);
    }
    return [...keys];
}

async function syncTopicCounts(db: DB, topicId: number) {
    const [replyCountRow, likeCountRow] = await Promise.all([
        db.select({ count: sql<number>`count(*)` })
            .from(posts)
            .where(and(eq(posts.topicId, topicId), eq(posts.isOpeningPost, false), eq(posts.isHidden, false)))
            .get(),
        db.select({ count: sql<number>`count(*)` })
            .from(postLikes)
            .innerJoin(posts, eq(postLikes.postId, posts.id))
            .where(and(eq(posts.topicId, topicId), eq(posts.isHidden, false)))
            .get(),
    ]);
    await db.update(topics).set({
        replyCount: Number(replyCountRow?.count ?? 0),
        likeCount: Number(likeCountRow?.count ?? 0),
    }).where(eq(topics.id, topicId));
}

async function deleteUnreferencedMediaKeys(
    db: DB,
    candidateKeys: string[],
    bucket?: Pick<R2Bucket, 'delete'> | null,
): Promise<string[]> {
    if (!candidateKeys.length) return [];
    const deleted: string[] = [];
    for (const key of candidateKeys) {
        // Use instr() instead of LIKE: Cloudflare D1 rejects LIKE patterns longer than ~50 bytes.
        const mediaPath = `/api/media/${key}`;
        const stillUsed = await db.select({ id: posts.id })
            .from(posts)
            .where(or(eq(posts.imageKey, key), sql`instr(${posts.bodyMarkdown}, ${mediaPath}) > 0`))
            .limit(1)
            .get();
        if (stillUsed) continue;
        if (bucket) {
            try {
                await bucket.delete(key);
            } catch (err) {
                console.error('[r2-cleanup] failed to delete key', key, err);
                continue;
            }
        }
        deleted.push(key);
    }
    return deleted;
}

export async function restoreForumPost(db: DB, postId: number) {
    const post = await db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post || !post.isHidden) return null;

    await db.update(posts).set({ isHidden: false, updatedAt: new Date() }).where(eq(posts.id, postId));
    if (post.isOpeningPost) {
        await db.update(topics).set({ isHidden: false }).where(eq(topics.id, post.topicId));
    }
    await syncTopicCounts(db, post.topicId);
    return post;
}

export async function permanentlyDeleteForumPost(
    db: DB,
    postId: number,
    bucket?: Pick<R2Bucket, 'delete'> | null,
) {
    const post = await db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post) return null;

    if (post.isOpeningPost) {
        const allPosts = await db.select({ imageKey: posts.imageKey, bodyMarkdown: posts.bodyMarkdown })
            .from(posts).where(eq(posts.topicId, post.topicId)).all();
        const keys = [...new Set(allPosts.flatMap((p) => extractMediaKeysFromPost(p)))];
        await db.delete(topics).where(eq(topics.id, post.topicId));
        const deletedMediaKeys = await deleteUnreferencedMediaKeys(db, keys, bucket);
        return { post, topicDeleted: true, deletedMediaKeys };
    }

    const keys = extractMediaKeysFromPost(post);
    await db.delete(posts).where(eq(posts.id, postId));
    await syncTopicCounts(db, post.topicId);
    const deletedMediaKeys = await deleteUnreferencedMediaKeys(db, keys, bucket);
    return { post, topicDeleted: false, deletedMediaKeys };
}

forumRoutes.delete('/forum/posts/:id', ...memberOnly, async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    const postId = parseId(c.req.param('id'));
    if (!postId) return c.json({ error: 'Invalid post ID.' }, 400);

    const permanent = c.req.query('permanent') === '1';
    if (permanent) {
        if (!isEditor(user)) return c.json({ error: 'Forbidden' }, 403);
        const result = await permanentlyDeleteForumPost(db, postId, c.env.BUCKET);
        if (!result) return c.json({ error: 'Post not found.' }, 404);
        await logActivity(db, {
            category: 'forum',
            action: 'moderate_delete_post_permanent',
            actorUserId: user.id,
            targetUserId: result.post.userId,
            details: {
                postId,
                topicId: result.post.topicId,
                topicDeleted: result.topicDeleted,
                deletedMediaCount: result.deletedMediaKeys.length,
            },
        });
        return c.json({
            deleted: true,
            topicDeleted: result.topicDeleted,
            deletedMediaCount: result.deletedMediaKeys.length,
        });
    }

    const post = await db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post || post.isHidden) return c.json({ error: 'Post not found.' }, 404);
    if (post.userId !== user.id && !isEditor(user)) return c.json({ error: 'Forbidden' }, 403);

    await db.update(posts).set({ isHidden: true, updatedAt: new Date() }).where(eq(posts.id, postId));
    if (post.isOpeningPost) {
        await db.update(topics).set({ isHidden: true }).where(eq(topics.id, post.topicId));
    }
    await syncTopicCounts(db, post.topicId);

    if (post.userId !== user.id) {
        await logActivity(db, {
            category: 'forum',
            action: 'moderate_hide_post',
            actorUserId: user.id,
            targetUserId: post.userId,
            details: { postId, topicId: post.topicId, isOpeningPost: post.isOpeningPost },
        });
    }

    return c.json({ hidden: true, topicHidden: Boolean(post.isOpeningPost) });
});

forumRoutes.post('/forum/posts/:id/restore', ...memberOnly, async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    if (!isEditor(user)) return c.json({ error: 'Forbidden' }, 403);

    const postId = parseId(c.req.param('id'));
    if (!postId) return c.json({ error: 'Invalid post ID.' }, 400);

    const restored = await restoreForumPost(db, postId);
    if (!restored) return c.json({ error: 'Hidden post not found.' }, 404);

    await logActivity(db, {
        category: 'forum',
        action: 'moderate_restore_post',
        actorUserId: user.id,
        targetUserId: restored.userId,
        details: { postId, topicId: restored.topicId, isOpeningPost: restored.isOpeningPost },
    });

    return c.json({ restored: true, topicRestored: Boolean(restored.isOpeningPost) });
});

forumRoutes.post('/forum/posts/:id/like', ...memberOnly, async (c) => {
    const postId = parseId(c.req.param('id'));
    if (!postId) return c.json({ error: 'Invalid post ID.' }, 400);

    const result = await togglePostLike(getDb(c), postId, c.get('user').id);
    if (!result) return c.json({ error: 'Post not found.' }, 404);
    return c.json(result);
});

forumRoutes.post('/forum/topics/:id/moderate', ...memberOnly, async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    if (!isEditor(user)) return c.json({ error: 'Forbidden' }, 403);

    const topicId = parseId(c.req.param('id'));
    if (!topicId) return c.json({ error: 'Invalid topic ID.' }, 400);

    const topic = await db.select().from(topics).where(eq(topics.id, topicId)).get();
    if (!topic) return c.json({ error: 'Topic not found.' }, 404);

    const body = await c.req.json<{
        isPinned?: boolean;
        isPinnedGlobal?: boolean;
        isLocked?: boolean;
        isHidden?: boolean;
        categoryId?: number;
    }>().catch(() => ({} as {
        isPinned?: boolean;
        isPinnedGlobal?: boolean;
        isLocked?: boolean;
        isHidden?: boolean;
        categoryId?: number;
    }));

    const updates: Partial<typeof topics.$inferInsert> = {};
    if (typeof body.isPinned === 'boolean') updates.isPinned = body.isPinned;
    if (typeof body.isPinnedGlobal === 'boolean') {
        updates.isPinnedGlobal = body.isPinnedGlobal;
        if (body.isPinnedGlobal) updates.isPinned = true;
    }
    if (typeof body.isLocked === 'boolean') updates.isLocked = body.isLocked;
    if (typeof body.isHidden === 'boolean') updates.isHidden = body.isHidden;
    if (body.categoryId !== undefined) {
        const catId = Number(body.categoryId);
        const cat = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, catId)).get();
        if (!cat) return c.json({ error: 'Category not found.' }, 400);
        updates.categoryId = catId;
    }

    if (Object.keys(updates).length) {
        await db.update(topics).set(updates).where(eq(topics.id, topicId));
        await logActivity(db, {
            category: 'forum',
            action: 'moderate_topic',
            actorUserId: user.id,
            targetUserId: topic.userId,
            details: { topicId, updates },
        });
    }

    const updated = await db.select().from(topics).where(eq(topics.id, topicId)).get();
    return c.json(updated);
});

export default forumRoutes;
