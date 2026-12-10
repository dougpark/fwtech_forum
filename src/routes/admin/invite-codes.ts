import { Hono } from 'hono';
import { desc, eq } from 'drizzle-orm';
import { inviteCodeRedemptions, inviteCodes, users } from '../../db/schema';
import { getDb, logActivity, parseId } from '../../lib/context';
import { generateInviteCode, isValidInviteCodeFormat, normalizeInviteCode } from '../../lib/invite-codes';
import { requireAdmin, requireAuth, type AppEnv } from '../../middleware/auth';

const adminInviteCodes = new Hono<AppEnv>();
const adminOnly = [requireAuth(), requireAdmin()] as const;

function parseMaxUses(raw: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
    if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 100_000) {
        return { ok: false, error: 'Max uses must be a whole number of at least 1, or blank for unlimited.' };
    }
    return { ok: true, value: n };
}

function parseExpiresAt(raw: unknown): { ok: true; value: Date | null } | { ok: false; error: string } {
    if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
    if (typeof raw !== 'string') return { ok: false, error: 'Invalid expiration date.' };
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return { ok: false, error: 'Invalid expiration date.' };
    return { ok: true, value: parsed };
}

adminInviteCodes.get('/invite-codes', ...adminOnly, async (c) => {
    const db = getDb(c);
    const [codes, redemptions] = await Promise.all([
        db.select().from(inviteCodes).orderBy(desc(inviteCodes.createdAt)).all(),
        db.select({
            id: inviteCodeRedemptions.id,
            inviteCodeId: inviteCodeRedemptions.inviteCodeId,
            userId: inviteCodeRedemptions.userId,
            redeemedAt: inviteCodeRedemptions.redeemedAt,
            email: users.email,
            fullName: users.fullName,
            displayName: users.displayName,
        })
            .from(inviteCodeRedemptions)
            .leftJoin(users, eq(inviteCodeRedemptions.userId, users.id))
            .orderBy(desc(inviteCodeRedemptions.redeemedAt))
            .all(),
    ]);

    const byCodeId = new Map<number, typeof redemptions>();
    for (const r of redemptions) {
        const list = byCodeId.get(r.inviteCodeId) ?? [];
        list.push(r);
        byCodeId.set(r.inviteCodeId, list);
    }

    return c.json(codes.map((item) => ({
        ...item,
        redemptions: (byCodeId.get(item.id) ?? []).map((r) => ({
            id: r.id,
            userId: r.userId,
            email: r.email ?? 'Unknown',
            fullName: r.fullName ?? null,
            displayName: r.displayName || r.fullName || r.email || 'Unknown',
            redeemedAt: r.redeemedAt,
        })),
    })));
});

adminInviteCodes.post('/invite-codes', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const body = await c.req.json<{ code?: string; label?: string; maxUses?: number | string | null; expiresAt?: string | null }>()
        .catch(() => ({} as { code?: string; label?: string; maxUses?: number | string | null; expiresAt?: string | null }));

    const code = body.code?.trim() ? normalizeInviteCode(body.code) : generateInviteCode();
    if (!isValidInviteCodeFormat(code)) {
        return c.json({ error: 'Invite code must be 3–40 characters using letters, numbers, hyphens, or underscores.' }, 400);
    }

    const label = body.label?.trim().slice(0, 120) || null;
    const maxUsesResult = parseMaxUses(body.maxUses);
    if (!maxUsesResult.ok) return c.json({ error: maxUsesResult.error }, 400);
    const expiresAtResult = parseExpiresAt(body.expiresAt);
    if (!expiresAtResult.ok) return c.json({ error: expiresAtResult.error }, 400);

    const existing = await db.select({ id: inviteCodes.id }).from(inviteCodes).where(eq(inviteCodes.code, code)).get();
    if (existing) return c.json({ error: `Invite code "${code}" already exists.` }, 409);

    const [created] = await db.insert(inviteCodes).values({
        code,
        label,
        maxUses: maxUsesResult.value,
        expiresAt: expiresAtResult.value,
        isActive: true,
        createdByUserId: actor.id,
    }).returning();

    await logActivity(db, {
        category: 'invite_codes',
        action: 'create_invite_code',
        actorUserId: actor.id,
        details: { inviteCodeId: created!.id, code, label, maxUses: maxUsesResult.value },
    });

    return c.json({ ...created, redemptions: [] }, 201);
});

adminInviteCodes.patch('/invite-codes/:id', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const id = parseId(c.req.param('id'));
    if (!id) return c.json({ error: 'Invalid invite code ID.' }, 400);

    const existing = await db.select().from(inviteCodes).where(eq(inviteCodes.id, id)).get();
    if (!existing) return c.json({ error: 'Invite code not found.' }, 404);

    const body = await c.req.json<{ isActive?: boolean; label?: string | null; maxUses?: number | string | null; expiresAt?: string | null }>()
        .catch(() => ({} as { isActive?: boolean; label?: string | null; maxUses?: number | string | null; expiresAt?: string | null }));

    const updates: Partial<typeof inviteCodes.$inferInsert> = {};
    if (body.isActive !== undefined) {
        if (typeof body.isActive !== 'boolean') return c.json({ error: 'Active status must be on or off.' }, 400);
        updates.isActive = body.isActive;
    }
    if (body.label !== undefined) {
        updates.label = body.label?.trim().slice(0, 120) || null;
    }
    if (body.maxUses !== undefined) {
        const maxUsesResult = parseMaxUses(body.maxUses);
        if (!maxUsesResult.ok) return c.json({ error: maxUsesResult.error }, 400);
        updates.maxUses = maxUsesResult.value;
    }
    if (body.expiresAt !== undefined) {
        const expiresAtResult = parseExpiresAt(body.expiresAt);
        if (!expiresAtResult.ok) return c.json({ error: expiresAtResult.error }, 400);
        updates.expiresAt = expiresAtResult.value;
    }

    if (Object.keys(updates).length) {
        await db.update(inviteCodes).set(updates).where(eq(inviteCodes.id, id));
        await logActivity(db, {
            category: 'invite_codes',
            action: 'update_invite_code',
            actorUserId: actor.id,
            details: { inviteCodeId: id, code: existing.code, updates },
        });
    }

    const updated = await db.select().from(inviteCodes).where(eq(inviteCodes.id, id)).get();
    return c.json(updated);
});

adminInviteCodes.delete('/invite-codes/:id', ...adminOnly, async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const id = parseId(c.req.param('id'));
    if (!id) return c.json({ error: 'Invalid invite code ID.' }, 400);

    const existing = await db.select().from(inviteCodes).where(eq(inviteCodes.id, id)).get();
    if (!existing) return c.json({ error: 'Invite code not found.' }, 404);

    await db.delete(inviteCodes).where(eq(inviteCodes.id, id));
    await logActivity(db, {
        category: 'invite_codes',
        action: 'delete_invite_code',
        actorUserId: actor.id,
        details: { inviteCodeId: id, code: existing.code },
    });

    return c.json({ deleted: true });
});

export default adminInviteCodes;
