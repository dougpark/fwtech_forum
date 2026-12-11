import { describe, expect, test } from 'bun:test';
import { users } from '../db/schema';
import { createTestDb } from '../test/db';
import {
    createForumReply,
    createForumTopic,
    getForumTopic,
    listForumCategories,
    listForumTopics,
    makeExcerpt,
    togglePostLike,
} from './forum';

describe('forum core', () => {
    test('makeExcerpt strips markdown syntax cleanly', () => {
        expect(makeExcerpt('**Hello** [world](https://example.com) ![img](a.png)\n- item')).toBe('Hello world - item');
    });

    test('migration seeds the 4 curated categories and tracks topic counts', async () => {
        const { db } = createTestDb();
        const initial = await listForumCategories(db);
        expect(initial.categories.map((c) => c.slug)).toEqual([
            'lecture-follow-ups',
            'everyday-tech',
            'privacy-security',
            'show-and-tell',
        ]);
        expect(initial.totalTopics).toBe(0);
    });

    test('topics, replies, unread tracking, likes, and email privacy work end-to-end', async () => {
        const { db } = createTestDb();
        const [alice] = await db.insert(users)
            .values({ email: 'alice-private@example.com', fullName: 'Alice Smith', displayName: 'Alice S.', isMember: true })
            .returning();
        const [bob] = await db.insert(users)
            .values({ email: 'bob-private@example.com', fullName: 'Bob Miller', displayName: 'Bob M.', isMember: true })
            .returning();

        const { categories } = await listForumCategories(db);
        const everydayTech = categories.find((c) => c.slug === 'everyday-tech')!;

        const { topic, openingPost } = await createForumTopic(db, alice!.id, {
            categoryId: everydayTech.id,
            title: 'Best mesh Wi-Fi for plaster walls?',
            bodyMarkdown: 'Looking for **reliable** options for a 2-story home.',
        });

        // Author has read their own topic; another member sees it as unread.
        const aliceList = await listForumTopics(db, alice!.id);
        expect(aliceList.topics).toHaveLength(1);
        expect(aliceList.topics[0]!.isUnread).toBe(false);
        expect(aliceList.topics[0]!.authorName).toBe('Alice S.');

        const bobListBefore = await listForumTopics(db, bob!.id, { tab: 'unread' });
        expect(bobListBefore.topics).toHaveLength(1);
        expect(bobListBefore.topics[0]!.isUnread).toBe(true);

        // Opening the topic marks it read for Bob.
        const bobDetail = await getForumTopic(db, topic.id, { id: bob!.id, canModerate: false });
        expect(bobDetail).not.toBeNull();
        expect(bobDetail!.posts).toHaveLength(1);

        const bobUnreadAfterRead = await listForumTopics(db, bob!.id, { tab: 'unread' });
        expect(bobUnreadAfterRead.topics).toHaveLength(0);

        // Toggle like on opening post and verify topic likeCount stays in sync.
        const liked = await togglePostLike(db, openingPost.id, bob!.id);
        expect(liked).toEqual({ liked: true, postLikeCount: 1, topicLikeCount: 1 });
        const unliked = await togglePostLike(db, openingPost.id, bob!.id);
        expect(unliked).toEqual({ liked: false, postLikeCount: 0, topicLikeCount: 0 });
        await togglePostLike(db, openingPost.id, bob!.id);

        // Bob replies -> replyCount increments.
        const reply = await createForumReply(db, topic.id, bob!.id, { bodyMarkdown: 'Try Eero or Deco!' });
        expect(reply.topicId).toBe(topic.id);

        const refreshedDetail = await getForumTopic(db, topic.id, { id: alice!.id, canModerate: false });
        expect(refreshedDetail!.topic.replyCount).toBe(1);
        expect(refreshedDetail!.topic.likeCount).toBe(1);
        expect(refreshedDetail!.posts).toHaveLength(2);

        // Ensure member emails never appear in forum responses.
        const serialized = JSON.stringify({ aliceList, refreshedDetail });
        expect(serialized).not.toContain('alice-private@example.com');
        expect(serialized).not.toContain('bob-private@example.com');
    });
});
