import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { inviteCodeRedemptions, inviteCodes } from '../db/schema';
import type { DB } from './context';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;

export function normalizeInviteCode(raw: string): string {
    return raw.trim().toUpperCase().replace(/\s+/g, '-');
}

export function isValidInviteCodeFormat(code: string): boolean {
    return CODE_PATTERN.test(code);
}

export function generateInviteCode(prefix = 'FWTECH'): string {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const suffix = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
    return `${prefix}-${suffix}`;
}

export type RedeemInviteResult =
    | { ok: true; inviteCode: typeof inviteCodes.$inferSelect; alreadyRedeemed: boolean }
    | { ok: false; error: string; status: 400 };

/** Checks whether an invite code is currently usable without consuming a use. */
export async function validateInviteCode(
    db: DB,
    rawCode: string,
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
    const code = normalizeInviteCode(rawCode);
    if (!code) return { ok: false, error: 'Enter a valid invite code.' };

    const row = await db.select().from(inviteCodes).where(eq(inviteCodes.code, code)).get();
    if (!row || !row.isActive) {
        return { ok: false, error: 'That invite code is invalid or no longer active.' };
    }
    if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
        return { ok: false, error: 'That invite code has expired.' };
    }
    if (row.maxUses !== null && row.usesCount >= row.maxUses) {
        return { ok: false, error: 'That invite code has reached its maximum number of uses.' };
    }
    return { ok: true, code };
}

export async function redeemInviteCode(db: DB, userId: number, rawCode: string): Promise<RedeemInviteResult> {
    const code = normalizeInviteCode(rawCode);
    if (!code) return { ok: false, error: 'Enter a valid invite code.', status: 400 };

    const row = await db.select().from(inviteCodes).where(eq(inviteCodes.code, code)).get();
    if (!row || !row.isActive) {
        return { ok: false, error: 'That invite code is invalid or no longer active.', status: 400 };
    }
    if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
        return { ok: false, error: 'That invite code has expired.', status: 400 };
    }

    const existingRedemption = await db.select({ id: inviteCodeRedemptions.id })
        .from(inviteCodeRedemptions)
        .where(and(eq(inviteCodeRedemptions.inviteCodeId, row.id), eq(inviteCodeRedemptions.userId, userId)))
        .get();
    if (existingRedemption) {
        return { ok: true, inviteCode: row, alreadyRedeemed: true };
    }

    // Atomically claim a use so concurrent redemptions cannot exceed maxUses.
    const claimed = await db.update(inviteCodes)
        .set({ usesCount: sql`${inviteCodes.usesCount} + 1` })
        .where(and(
            eq(inviteCodes.id, row.id),
            eq(inviteCodes.isActive, true),
            or(isNull(inviteCodes.maxUses), lt(inviteCodes.usesCount, inviteCodes.maxUses)),
        ))
        .returning()
        .get();

    if (!claimed) {
        return { ok: false, error: 'That invite code has reached its maximum number of uses.', status: 400 };
    }

    await db.insert(inviteCodeRedemptions).values({
        inviteCodeId: row.id,
        userId,
        redeemedAt: new Date(),
    });

    return { ok: true, inviteCode: claimed, alreadyRedeemed: false };
}
