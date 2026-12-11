import { Hono } from 'hono';
import { desc, eq } from 'drizzle-orm';
import { notices, users } from '../../db/schema';
import { getDb, logActivity, parseId } from '../../lib/context';
import { requireAdmin, requireAuth, type AppEnv } from '../../middleware/auth';

const adminNotices = new Hono<AppEnv>();
const adminOnly = [requireAuth(), requireAdmin()] as const;

function parseExpiresAt(raw: unknown): { ok: true; value: Date | null } | { ok: false; error: string } {
    if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
    if (typeof raw !== 'string') return { ok: false, error: 'Invalid expiration date.' };
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return { ok: false, error: 'Invalid expiration date.' };
    return { ok: true, value: parsed };
}

adminNotices.get('/notices', ...adminOnly, async (c) => {
    const rows = await getDb(c)
        .select({
            id: notices.id,
            title: notices.title,
            bodyMarkdown: notices.bodyMarkdown,
            isPinned: notices.isPinned,
            isPublished: notices.isPublished,
            expiresAt: notices.expiresAt,
            createdAt: notices.createdAt,
            updatedAt: notices.updatedAt,
            authorDisplayName: users.displayName,
            authorFullName: users.fullName,
            authorEmail: users.email,
        })
        .from(notices)
        .leftJoin(users, eq(notices.authorUserId, users.id))
        .orderBy(desc(notices.isPinned), desc(notices.createdAt))
        .all();

    return c.json(rows.map((row) => ({
        id: row.id,
        title: row.title,
        bodyMarkdown: row.bodyMarkdown,
        isPinned: Boolean(row.isPinned),
        isPublished: Boolean(row.isPublished),
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        authorName: row.authorDisplayName || row.authorFullName || row.authorEmail || 'Admin',
    })));
});

adminNotices.post('/notices', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const body = await c.req.json<{
        title?: string;
        bodyMarkdown?: string;
        isPinned?: boolean;
        isPublished?: boolean;
        expiresAt?: string | null;
    }>().catch(() => ({} as {
        title?: string;
        bodyMarkdown?: string;
        isPinned?: boolean;
        isPublished?: boolean;
        expiresAt?: string | null;
    }));

    const title = body.title?.trim().slice(0, 160) ?? '';
    const bodyMarkdown = body.bodyMarkdown?.trim().slice(0, 10_000) ?? '';
    if (!title) return c.json({ error: 'Notice title is required.' }, 400);
    if (!bodyMarkdown) return c.json({ error: 'Notice content is required.' }, 400);

    const expiresAtResult = parseExpiresAt(body.expiresAt);
    if (!expiresAtResult.ok) return c.json({ error: expiresAtResult.error }, 400);

    const now = new Date();
    const [created] = await db.insert(notices).values({
        title,
        bodyMarkdown,
        isPinned: Boolean(body.isPinned),
        isPublished: body.isPublished !== undefined ? Boolean(body.isPublished) : true,
        expiresAt: expiresAtResult.value,
        authorUserId: actor.id,
        createdAt: now,
        updatedAt: now,
    }).returning();

    await logActivity(db, {
        category: 'notices',
        action: 'create_notice',
        actorUserId: actor.id,
        details: { noticeId: created!.id, title },
    });

    return c.json({
        ...created,
        authorName: actor.displayName || actor.fullName || actor.email,
    }, 201);
});

adminNotices.put('/notices/:id', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const id = parseId(c.req.param('id'));
    if (!id) return c.json({ error: 'Invalid notice ID.' }, 400);

    const existing = await db.select().from(notices).where(eq(notices.id, id)).get();
    if (!existing) return c.json({ error: 'Notice not found.' }, 404);

    const body = await c.req.json<{
        title?: string;
        bodyMarkdown?: string;
        isPinned?: boolean;
        isPublished?: boolean;
        expiresAt?: string | null;
    }>().catch(() => ({} as {
        title?: string;
        bodyMarkdown?: string;
        isPinned?: boolean;
        isPublished?: boolean;
        expiresAt?: string | null;
    }));

    const updates: Partial<typeof notices.$inferInsert> = { updatedAt: new Date() };
    if (body.title !== undefined) {
        const title = body.title.trim().slice(0, 160);
        if (!title) return c.json({ error: 'Notice title is required.' }, 400);
        updates.title = title;
    }
    if (body.bodyMarkdown !== undefined) {
        const bodyMarkdown = body.bodyMarkdown.trim().slice(0, 10_000);
        if (!bodyMarkdown) return c.json({ error: 'Notice content is required.' }, 400);
        updates.bodyMarkdown = bodyMarkdown;
    }
    if (body.isPinned !== undefined) {
        if (typeof body.isPinned !== 'boolean') return c.json({ error: 'Pinned must be on or off.' }, 400);
        updates.isPinned = body.isPinned;
    }
    if (body.isPublished !== undefined) {
        if (typeof body.isPublished !== 'boolean') return c.json({ error: 'Published must be on or off.' }, 400);
        updates.isPublished = body.isPublished;
    }
    if (body.expiresAt !== undefined) {
        const expiresAtResult = parseExpiresAt(body.expiresAt);
        if (!expiresAtResult.ok) return c.json({ error: expiresAtResult.error }, 400);
        updates.expiresAt = expiresAtResult.value;
    }

    await db.update(notices).set(updates).where(eq(notices.id, id));
    await logActivity(db, {
        category: 'notices',
        action: 'update_notice',
        actorUserId: actor.id,
        details: { noticeId: id, title: updates.title ?? existing.title },
    });

    const updated = await db.select().from(notices).where(eq(notices.id, id)).get();
    return c.json(updated);
});

adminNotices.delete('/notices/:id', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const id = parseId(c.req.param('id'));
    if (!id) return c.json({ error: 'Invalid notice ID.' }, 400);

    const existing = await db.select().from(notices).where(eq(notices.id, id)).get();
    if (!existing) return c.json({ error: 'Notice not found.' }, 404);

    await db.delete(notices).where(eq(notices.id, id));
    await logActivity(db, {
        category: 'notices',
        action: 'delete_notice',
        actorUserId: actor.id,
        details: { noticeId: id, title: existing.title },
    });

    return c.json({ deleted: true });
});

export default adminNotices;
