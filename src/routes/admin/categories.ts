import { Hono } from 'hono';
import { asc, eq, sql } from 'drizzle-orm';
import { categories, topics } from '../../db/schema';
import { getDb, logActivity, parseId } from '../../lib/context';
import { requireAdmin, requireAuth, type AppEnv } from '../../middleware/auth';

const adminCategories = new Hono<AppEnv>();
const adminOnly = [requireAuth(), requireAdmin()] as const;

const ALLOWED_ICONS = new Set(['presentation', 'laptop', 'shield', 'lightbulb', 'message-square', 'book-open', 'wrench', 'sparkles']);
const ALLOWED_COLORS = new Set(['accent', 'success', 'warning', 'danger']);

function slugify(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
}

adminCategories.get('/categories', ...adminOnly, async (c) => {
    const db = getDb(c);
    const [rows, counts] = await Promise.all([
        db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.id)).all(),
        db.select({
            categoryId: topics.categoryId,
            count: sql<number>`count(*)`,
        }).from(topics).where(eq(topics.isHidden, false)).groupBy(topics.categoryId).all(),
    ]);
    const countMap = new Map(counts.map((r) => [r.categoryId, Number(r.count)]));
    return c.json(rows.map((row) => ({
        ...row,
        isArchived: Boolean(row.isArchived),
        topicCount: countMap.get(row.id) ?? 0,
    })));
});

adminCategories.post('/categories', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const body = await c.req.json<{
        name?: string;
        slug?: string;
        description?: string;
        icon?: string;
        colorToken?: string;
        sortOrder?: number;
    }>().catch(() => ({} as {
        name?: string;
        slug?: string;
        description?: string;
        icon?: string;
        colorToken?: string;
        sortOrder?: number;
    }));

    const name = body.name?.trim().slice(0, 80) ?? '';
    if (!name) return c.json({ error: 'Category name is required.' }, 400);

    const slug = slugify(body.slug?.trim() || name);
    if (!slug) return c.json({ error: 'A valid category slug is required.' }, 400);

    const existing = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).get();
    if (existing) return c.json({ error: `A category with slug "${slug}" already exists.` }, 409);

    const icon = body.icon && ALLOWED_ICONS.has(body.icon) ? body.icon : 'message-square';
    const colorToken = body.colorToken && ALLOWED_COLORS.has(body.colorToken) ? body.colorToken : 'accent';
    const sortOrder = Number.isInteger(Number(body.sortOrder)) ? Number(body.sortOrder) : 10;
    const description = body.description?.trim().slice(0, 240) || null;

    const [created] = await db.insert(categories).values({
        name,
        slug,
        description,
        icon,
        colorToken,
        sortOrder,
        isArchived: false,
    }).returning();

    await logActivity(db, {
        category: 'forum',
        action: 'create_category',
        actorUserId: actor.id,
        details: { categoryId: created!.id, name, slug },
    });

    return c.json({ ...created, topicCount: 0 }, 201);
});

adminCategories.put('/categories/:id', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const id = parseId(c.req.param('id'));
    if (!id) return c.json({ error: 'Invalid category ID.' }, 400);

    const existing = await db.select().from(categories).where(eq(categories.id, id)).get();
    if (!existing) return c.json({ error: 'Category not found.' }, 404);

    const body = await c.req.json<{
        name?: string;
        slug?: string;
        description?: string | null;
        icon?: string;
        colorToken?: string;
        sortOrder?: number;
        isArchived?: boolean;
    }>().catch(() => ({} as {
        name?: string;
        slug?: string;
        description?: string | null;
        icon?: string;
        colorToken?: string;
        sortOrder?: number;
        isArchived?: boolean;
    }));

    const updates: Partial<typeof categories.$inferInsert> = {};
    if (body.name !== undefined) {
        const name = body.name.trim().slice(0, 80);
        if (!name) return c.json({ error: 'Category name is required.' }, 400);
        updates.name = name;
    }
    if (body.slug !== undefined) {
        const slug = slugify(body.slug);
        if (!slug) return c.json({ error: 'A valid category slug is required.' }, 400);
        const dup = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).get();
        if (dup && dup.id !== id) return c.json({ error: `A category with slug "${slug}" already exists.` }, 409);
        updates.slug = slug;
    }
    if (body.description !== undefined) updates.description = body.description?.trim().slice(0, 240) || null;
    if (body.icon !== undefined && ALLOWED_ICONS.has(body.icon)) updates.icon = body.icon;
    if (body.colorToken !== undefined && ALLOWED_COLORS.has(body.colorToken)) updates.colorToken = body.colorToken;
    if (body.sortOrder !== undefined && Number.isInteger(Number(body.sortOrder))) updates.sortOrder = Number(body.sortOrder);
    if (body.isArchived !== undefined) {
        if (typeof body.isArchived !== 'boolean') return c.json({ error: 'Archived status must be on or off.' }, 400);
        updates.isArchived = body.isArchived;
    }

    if (Object.keys(updates).length) {
        await db.update(categories).set(updates).where(eq(categories.id, id));
        await logActivity(db, {
            category: 'forum',
            action: 'update_category',
            actorUserId: actor.id,
            details: { categoryId: id, updates },
        });
    }

    const updated = await db.select().from(categories).where(eq(categories.id, id)).get();
    return c.json(updated);
});

adminCategories.delete('/categories/:id', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const id = parseId(c.req.param('id'));
    if (!id) return c.json({ error: 'Invalid category ID.' }, 400);

    const existing = await db.select().from(categories).where(eq(categories.id, id)).get();
    if (!existing) return c.json({ error: 'Category not found.' }, 404);

    const topicCountRow = await db.select({ count: sql<number>`count(*)` }).from(topics).where(eq(topics.categoryId, id)).get();
    if ((topicCountRow?.count ?? 0) > 0) {
        return c.json({ error: 'This category still has discussions. Archive it instead of deleting.' }, 409);
    }

    await db.delete(categories).where(eq(categories.id, id));
    await logActivity(db, {
        category: 'forum',
        action: 'delete_category',
        actorUserId: actor.id,
        details: { categoryId: id, name: existing.name },
    });

    return c.json({ deleted: true });
});

export default adminCategories;
