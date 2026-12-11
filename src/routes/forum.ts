import { Hono } from 'hono';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { categories, postLikes, posts, topicReads, topics, users } from '../db/schema';
import { getDb, logActivity, parseId, type DB } from '../lib/context';
import { isEditor, requireAuth, requireMember, type AppEnv } from '../middleware/auth';

const forumRoutes = new Hono<AppEnv>();
const memberOnly = [requireAuth(), requireMember()] as const;

const PAGE_SIZE = 25;

export function makeExcerpt(markdown: string, maxLength = 150): string {
    const plain = markdown
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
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
    const orderBy = sortMode === 'likes'
        ? [desc(topics.isPinned), desc(topics.likeCount), desc(topics.lastPostAt)]
        : sortMode === 'newest'
            ? [desc(topics.isPinned), desc(topics.createdAt)]
            : [desc(topics.isPinned), desc(topics.lastPostAt)];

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

    const { topic } = await createForumTopic(db, user.id, { categoryId, title, bodyMarkdown, imageKey });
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

forumRoutes.delete('/forum/posts/:id', ...memberOnly, async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    const postId = parseId(c.req.param('id'));
    if (!postId) return c.json({ error: 'Invalid post ID.' }, 400);

    const post = await db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post || post.isHidden) return c.json({ error: 'Post not found.' }, 404);
    if (post.userId !== user.id && !isEditor(user)) return c.json({ error: 'Forbidden' }, 403);

    await db.update(posts).set({ isHidden: true, updatedAt: new Date() }).where(eq(posts.id, postId));
    if (post.isOpeningPost) {
        await db.update(topics).set({ isHidden: true }).where(eq(topics.id, post.topicId));
    } else {
        await db.update(topics)
            .set({ replyCount: sql`max(0, ${topics.replyCount} - 1)` })
            .where(eq(topics.id, post.topicId));
    }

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
        isLocked?: boolean;
        isHidden?: boolean;
        categoryId?: number;
    }>().catch(() => ({} as {
        isPinned?: boolean;
        isLocked?: boolean;
        isHidden?: boolean;
        categoryId?: number;
    }));

    const updates: Partial<typeof topics.$inferInsert> = {};
    if (typeof body.isPinned === 'boolean') updates.isPinned = body.isPinned;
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
