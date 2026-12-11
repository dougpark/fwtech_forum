import { describe, expect, test } from 'bun:test';
import { createTestDb } from '../test/db';
import { checkRateLimit } from './rate-limit';

describe('checkRateLimit', () => {
    test('allows up to max requests per window, blocks overflow, and resets after window elapses', async () => {
        const { db } = createTestDb();
        const t0 = new Date('2026-12-10T22:00:00Z');
        const opts = { max: 3, windowMs: 60_000 };

        expect(await checkRateLimit(db, 'test:1', opts, t0)).toEqual({ allowed: true });
        expect(await checkRateLimit(db, 'test:1', opts, new Date(t0.getTime() + 10_000))).toEqual({ allowed: true });
        expect(await checkRateLimit(db, 'test:1', opts, new Date(t0.getTime() + 20_000))).toEqual({ allowed: true });

        const blocked = await checkRateLimit(db, 'test:1', opts, new Date(t0.getTime() + 25_000));
        expect(blocked.allowed).toBe(false);
        if (!blocked.allowed) expect(blocked.retryAfterSeconds).toBe(35);

        // Different key is unaffected.
        expect(await checkRateLimit(db, 'test:2', opts, new Date(t0.getTime() + 25_000))).toEqual({ allowed: true });

        // Once the window elapses, requests are allowed again.
        expect(await checkRateLimit(db, 'test:1', opts, new Date(t0.getTime() + 61_000))).toEqual({ allowed: true });
    });
});
