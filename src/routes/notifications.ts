import { Hono } from 'hono';
import { and, desc, eq, sql } from 'drizzle-orm';
import { notifications, topics, users } from '../db/schema';
import { getDb, parseId, type DB } from '../lib/context';
import { requireAuth, requireMember, type AppEnv } from '../middleware/auth';

const notificationRoutes = new Hono<AppEnv>();
const memberOnly = [requireAuth(), requireMember()] as const;

export async function listUserNotifications(db: DB, userId: number, limit = 30) {
    const rows = await db
        .select({
            id: notifications.id,
            type: notifications.type,
            topicId: notifications.topicId,
            postId: notifications.postId,
            isRead: notifications.isRead,
            createdAt: notifications.createdAt,
            actorId: notifications.actorUserId,
            actorDisplayName: users.displayName,
            actorFullName: users.fullName,
            topicTitle: topics.title,
        })
        .from(notifications)
        .leftJoin(users, eq(notifications.actorUserId, users.id))
        .leftJoin(topics, eq(notifications.topicId, topics.id))
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(limit)
        .all();

    return rows.map((row) => ({
        id: row.id,
        type: row.type,
        topicId: row.topicId,
        postId: row.postId,
        topicTitle: row.topicTitle ?? 'Discussion',
        actorId: row.actorId,
        // Never expose actor email.
        actorName: row.actorDisplayName || row.actorFullName || 'A member',
        isRead: Boolean(row.isRead),
        createdAt: row.createdAt,
    }));
}

notificationRoutes.get('/notifications/unread-count', ...memberOnly, async (c) => {
    const row = await getDb(c)
        .select({ count: sql<number>`count(*)` })
        .from(notifications)
        .where(and(eq(notifications.userId, c.get('user').id), eq(notifications.isRead, false)))
        .get();
    return c.json({ count: Number(row?.count ?? 0) });
});

notificationRoutes.get('/notifications', ...memberOnly, async (c) => {
    return c.json(await listUserNotifications(getDb(c), c.get('user').id));
});

notificationRoutes.post('/notifications/:id/read', ...memberOnly, async (c) => {
    const id = parseId(c.req.param('id'));
    if (!id) return c.json({ error: 'Invalid notification ID.' }, 400);

    await getDb(c)
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, id), eq(notifications.userId, c.get('user').id)));

    return c.json({ read: true });
});

notificationRoutes.post('/notifications/read-all', ...memberOnly, async (c) => {
    await getDb(c)
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.userId, c.get('user').id), eq(notifications.isRead, false)));

    return c.json({ readAll: true });
});

export default notificationRoutes;
