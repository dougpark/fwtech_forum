import { describe, expect, test } from 'bun:test';
import { users } from '../db/schema';
import { extractMentionedUserIds, formatMentionsForMarkdown } from '../lib/mentions';
import { createTestDb } from '../test/db';
import {
    createForumReply,
    createForumTopic,
    getForumTopic,
    getMemberProfile,
    listForumCategories,
    listForumTopics,
    makeExcerpt,
    processPostMentionsAndNotifications,
    searchForum,
    togglePostLike,
} from './forum';
import { listUserNotifications } from './notifications';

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

    test('mentions, notifications, search, and member profiles respect privacy and membership', async () => {
        const { db } = createTestDb();
        const [alice] = await db.insert(users)
            .values({ email: 'alice-secret@example.com', fullName: 'Alice Smith', displayName: 'Alice Smith', bio: 'Loves gardening & Wi-Fi', isMember: true })
            .returning();
        const [bob] = await db.insert(users)
            .values({ email: 'bob-secret@example.com', fullName: 'Bob Miller', displayName: 'Bob M.', isMember: true })
            .returning();
        const [carol] = await db.insert(users)
            .values({ email: 'carol-secret@example.com', fullName: 'Carol Lee', displayName: 'Carol L.', isMember: true })
            .returning();

        const mentionText = `Thanks @[Carol L.](user:${carol!.id}) and @[Bob M.](user:${bob!.id})!`;
        expect(extractMentionedUserIds(mentionText)).toEqual([carol!.id, bob!.id]);
        expect(formatMentionsForMarkdown(mentionText)).toContain(`[@Carol L.](/members/${carol!.id})`);

        const { categories } = await listForumCategories(db);
        const cat = categories[0]!;
        const { topic } = await createForumTopic(db, alice!.id, {
            categoryId: cat.id,
            title: 'Backup drive recommendations',
            bodyMarkdown: 'Looking for an easy USB backup routine.',
        });

        const reply = await createForumReply(db, topic.id, bob!.id, { bodyMarkdown: mentionText });
        await processPostMentionsAndNotifications(db, {
            postId: reply.id,
            topicId: topic.id,
            topicTitle: topic.title,
            topicAuthorId: alice!.id,
            actorId: bob!.id,
            actorName: 'Bob M.',
            bodyMarkdown: mentionText,
            isReply: true,
        });

        // Carol gets a mention notification; Alice gets a reply notification; Bob does not self-notify.
        const carolNotifs = await listUserNotifications(db, carol!.id);
        expect(carolNotifs).toHaveLength(1);
        expect(carolNotifs[0]!.type).toBe('mention');
        expect(carolNotifs[0]!.actorName).toBe('Bob M.');

        const aliceNotifs = await listUserNotifications(db, alice!.id);
        expect(aliceNotifs).toHaveLength(1);
        expect(aliceNotifs[0]!.type).toBe('reply');

        const bobNotifs = await listUserNotifications(db, bob!.id);
        expect(bobNotifs).toHaveLength(0);

        // Search finds topic by title and member by displayName, but never matches or exposes emails.
        const searchByTopic = await searchForum(db, 'Backup');
        expect(searchByTopic.topics.map((t) => t.id)).toEqual([topic.id]);

        const searchByMember = await searchForum(db, 'Alice');
        expect(searchByMember.members.map((m) => m.id)).toEqual([alice!.id]);

        const searchByEmail = await searchForum(db, 'alice-secret@example.com');
        expect(searchByEmail.members).toHaveLength(0);

        // Member profile exposes bio, counts, and recent activity without email.
        const profile = await getMemberProfile(db, alice!.id);
        expect(profile).not.toBeNull();
        expect(profile!.member.displayName).toBe('Alice Smith');
        expect(profile!.member.bio).toBe('Loves gardening & Wi-Fi');
        expect(profile!.member.topicCount).toBe(1);
        expect(JSON.stringify({ carolNotifs, aliceNotifs, searchByMember, profile })).not.toContain('secret@example.com');
    });
});
