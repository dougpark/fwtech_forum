import { eq, sql } from 'drizzle-orm';
import { rateLimits } from '../db/schema';
import type { AppContext, DB } from './context';

export type RateLimitResult =
    | { allowed: true }
    | { allowed: false; retryAfterSeconds: number };

export function clientIp(c: AppContext): string {
    const cfIp = c.req.header('CF-Connecting-IP')?.trim();
    if (cfIp) return cfIp;
    const forwarded = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
    return forwarded || 'unknown';
}

export async function checkRateLimit(
    db: DB,
    key: string,
    options: { max: number; windowMs: number },
    now = new Date(),
): Promise<RateLimitResult> {
    const existing = await db.select().from(rateLimits).where(eq(rateLimits.key, key)).get();
    const elapsedMs = existing ? now.getTime() - existing.windowStartedAt.getTime() : Number.POSITIVE_INFINITY;

    if (!existing || elapsedMs >= options.windowMs) {
        await db.insert(rateLimits)
            .values({ key, windowStartedAt: now, count: 1 })
            .onConflictDoUpdate({
                target: rateLimits.key,
                set: { windowStartedAt: now, count: 1 },
            });
        return { allowed: true };
    }

    if (existing.count >= options.max) {
        const retryAfterSeconds = Math.max(1, Math.ceil((options.windowMs - elapsedMs) / 1000));
        return { allowed: false, retryAfterSeconds };
    }

    await db.update(rateLimits)
        .set({ count: sql`${rateLimits.count} + 1` })
        .where(eq(rateLimits.key, key));
    return { allowed: true };
}
