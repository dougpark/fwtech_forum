import { describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { inviteCodeRedemptions, inviteCodes, users } from '../db/schema';
import { createTestDb } from '../test/db';
import { generateInviteCode, isValidInviteCodeFormat, normalizeInviteCode, redeemInviteCode, validateInviteCode } from './invite-codes';

describe('invite codes', () => {
    test('normalizeInviteCode uppercases and trims codes, and generated codes pass format check', () => {
        expect(normalizeInviteCode('  spring 2026  ')).toBe('SPRING-2026');
        expect(isValidInviteCodeFormat('SPRING-2026')).toBe(true);
        expect(isValidInviteCodeFormat('AB')).toBe(false);
        expect(isValidInviteCodeFormat(generateInviteCode())).toBe(true);
    });

    test('redeemInviteCode tracks redemption, increments usesCount, and is case-insensitive', async () => {
        const { db } = createTestDb();
        const [user] = await db.insert(users).values({ email: 'jane@example.com' }).returning();
        const [code] = await db.insert(inviteCodes).values({ code: 'LECTURE-APR', label: 'April Lecture', maxUses: 5 }).returning();

        const result = await redeemInviteCode(db, user!.id, '  lecture-apr ');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.alreadyRedeemed).toBe(false);
        expect(result.inviteCode.usesCount).toBe(1);

        const redemptions = await db.select().from(inviteCodeRedemptions).where(eq(inviteCodeRedemptions.inviteCodeId, code!.id)).all();
        expect(redemptions).toHaveLength(1);
        expect(redemptions[0]!.userId).toBe(user!.id);
        expect(redemptions[0]!.redeemedAt).toBeInstanceOf(Date);

        // Re-redeeming by the same user is idempotent and does not increment usesCount again.
        const second = await redeemInviteCode(db, user!.id, 'LECTURE-APR');
        expect(second.ok).toBe(true);
        if (second.ok) expect(second.alreadyRedeemed).toBe(true);
        const refreshed = await db.select().from(inviteCodes).where(eq(inviteCodes.id, code!.id)).get();
        expect(refreshed!.usesCount).toBe(1);
    });

    test('redeemInviteCode enforces maxUses, expiration, and active status', async () => {
        const { db } = createTestDb();
        const [user1] = await db.insert(users).values({ email: 'one@example.com' }).returning();
        const [user2] = await db.insert(users).values({ email: 'two@example.com' }).returning();

        await db.insert(inviteCodes).values([
            { code: 'ONE-USE', maxUses: 1, isActive: true },
            { code: 'EXPIRED-1', expiresAt: new Date(Date.now() - 60_000), isActive: true },
            { code: 'INACTIVE-1', isActive: false },
        ]);

        const first = await redeemInviteCode(db, user1!.id, 'ONE-USE');
        expect(first.ok).toBe(true);

        const overLimit = await redeemInviteCode(db, user2!.id, 'ONE-USE');
        expect(overLimit.ok).toBe(false);
        if (!overLimit.ok) expect(overLimit.error).toContain('maximum');

        const expired = await redeemInviteCode(db, user2!.id, 'EXPIRED-1');
        expect(expired.ok).toBe(false);
        if (!expired.ok) expect(expired.error).toContain('expired');

        const inactive = await redeemInviteCode(db, user2!.id, 'INACTIVE-1');
        expect(inactive.ok).toBe(false);

        const missing = await redeemInviteCode(db, user2!.id, 'NO-SUCH-CODE');
        expect(missing.ok).toBe(false);
    });

    test('validateInviteCode pre-checks validity without consuming uses', async () => {
        const { db } = createTestDb();
        await db.insert(inviteCodes).values([
            { code: 'PRECHECK-1', maxUses: 1, usesCount: 0, isActive: true },
            { code: 'FULL-1', maxUses: 1, usesCount: 1, isActive: true },
        ]);

        const ok = await validateInviteCode(db, ' precheck-1 ');
        expect(ok).toEqual({ ok: true, code: 'PRECHECK-1' });

        // Still 0 uses after validateInviteCode.
        const row = await db.select().from(inviteCodes).where(eq(inviteCodes.code, 'PRECHECK-1')).get();
        expect(row!.usesCount).toBe(0);

        const full = await validateInviteCode(db, 'FULL-1');
        expect(full.ok).toBe(false);
    });
});
