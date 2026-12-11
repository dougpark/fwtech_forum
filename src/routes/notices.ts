import { Hono } from 'hono';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { notices, users } from '../db/schema';
import { getDb, type DB } from '../lib/context';
import { requireAuth, requireMember, type AppEnv } from '../middleware/auth';

const noticesRoutes = new Hono<AppEnv>();

export async function listActiveNotices(db: DB, now = new Date()) {
    const rows = await db
        .select({
            id: notices.id,
            title: notices.title,
            bodyMarkdown: notices.bodyMarkdown,
            isPinned: notices.isPinned,
            expiresAt: notices.expiresAt,
            createdAt: notices.createdAt,
            updatedAt: notices.updatedAt,
            authorDisplayName: users.displayName,
            authorFullName: users.fullName,
        })
        .from(notices)
        .leftJoin(users, eq(notices.authorUserId, users.id))
        .where(and(
            eq(notices.isPublished, true),
            or(isNull(notices.expiresAt), gt(notices.expiresAt, now)),
        ))
        .orderBy(desc(notices.isPinned), desc(notices.createdAt))
        .all();

    return rows.map((row) => ({
        id: row.id,
        title: row.title,
        bodyMarkdown: row.bodyMarkdown,
        isPinned: Boolean(row.isPinned),
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        // Never expose author email on member-facing endpoints.
        authorName: row.authorDisplayName || row.authorFullName || 'Community Admin',
    }));
}

noticesRoutes.get('/notices', requireAuth(), requireMember(), async (c) => {
    return c.json(await listActiveNotices(getDb(c)));
});

export default noticesRoutes;
