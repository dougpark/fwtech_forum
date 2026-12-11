import { describe, expect, test } from 'bun:test';
import { notices, users } from '../db/schema';
import { createTestDb } from '../test/db';
import { listActiveNotices } from './notices';

describe('notices', () => {
    test('listActiveNotices filters drafts/expired, sorts pinned first, and hides author email', async () => {
        const { db } = createTestDb();
        const [authorWithName] = await db.insert(users)
            .values({ email: 'private-admin@example.com', fullName: 'Doug Park', displayName: 'Doug Park', isAdmin: true })
            .returning();
        const [authorEmailOnly] = await db.insert(users)
            .values({ email: 'secret-only@example.com', isAdmin: true })
            .returning();

        const now = new Date('2026-12-10T18:00:00Z');
        await db.insert(notices).values([
            {
                title: 'Older Regular Notice',
                bodyMarkdown: 'Body 1',
                isPinned: false,
                isPublished: true,
                authorUserId: authorEmailOnly!.id,
                createdAt: new Date('2026-12-08T12:00:00Z'),
            },
            {
                title: 'Pinned Lecture Reminder',
                bodyMarkdown: 'Body 2',
                isPinned: true,
                isPublished: true,
                expiresAt: new Date('2026-12-20T00:00:00Z'),
                authorUserId: authorWithName!.id,
                createdAt: new Date('2026-12-07T12:00:00Z'),
            },
            {
                title: 'Draft Notice',
                bodyMarkdown: 'Hidden draft',
                isPinned: true,
                isPublished: false,
                authorUserId: authorWithName!.id,
                createdAt: new Date('2026-12-10T12:00:00Z'),
            },
            {
                title: 'Expired Notice',
                bodyMarkdown: 'Old event',
                isPinned: false,
                isPublished: true,
                expiresAt: new Date('2026-12-09T00:00:00Z'),
                authorUserId: authorWithName!.id,
                createdAt: new Date('2026-12-01T12:00:00Z'),
            },
        ]);

        const active = await listActiveNotices(db, now);
        expect(active.map((n) => n.title)).toEqual(['Pinned Lecture Reminder', 'Older Regular Notice']);
        expect(active[0]!.authorName).toBe('Doug Park');
        expect(active[1]!.authorName).toBe('Community Admin');
        expect(JSON.stringify(active)).not.toContain('private-admin@example.com');
        expect(JSON.stringify(active)).not.toContain('secret-only@example.com');
    });
});
