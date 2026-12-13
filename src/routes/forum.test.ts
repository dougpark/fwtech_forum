import { describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { posts, topics, users } from '../db/schema';
import { extractMentionedUserIds, formatMentionsForMarkdown } from '../lib/mentions';
import { createTestDb } from '../test/db';
import {
    createForumReply,
    createForumTopic,
    extractMediaKeysFromPost,
    getForumTopic,
    getMemberProfile,
    listForumCategories,
    listForumTopics,
    makeExcerpt,
    permanentlyDeleteForumPost,
    processPostMentionsAndNotifications,
    restoreForumPost,
    searchForum,
    togglePostLike,
} from './forum';
import { listUserNotifications } from './notifications';

describe('forum core', () => {
    test('makeExcerpt strips markdown syntax and formats list items with bullets', () => {
        expect(makeExcerpt('**Hello** [world](https://example.com) ![img](a.png)\n- item')).toBe('Hello world • item');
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

    test('global pins stay at top of All Discussions while category pins stay pinned only in their category', async () => {
        const { db } = createTestDb();
        const [member] = await db.insert(users)
            .values({ email: 'pin-test@example.com', fullName: 'Doug Park', displayName: 'Doug Park', isMember: true })
            .returning();
        const { categories } = await listForumCategories(db);
        const catA = categories[0]!;
        const catB = categories[1]!;

        const { topic: catPinned } = await createForumTopic(db, member!.id, {
            categoryId: catA.id,
            title: 'Category Pinned Old Topic',
            bodyMarkdown: 'Pinned in category A only.',
        });
        const { topic: globalPinned } = await createForumTopic(db, member!.id, {
            categoryId: catB.id,
            title: 'Global Pinned Announcement',
            bodyMarkdown: 'Pinned everywhere.',
        });
        const { topic: newestRegular } = await createForumTopic(db, member!.id, {
            categoryId: catA.id,
            title: 'Newest Regular Topic',
            bodyMarkdown: 'Most recent post.',
        });

        await db.update(topics).set({ isPinned: true, isPinnedGlobal: false, lastPostAt: new Date('2026-12-01T00:00:00Z') })
            .where(eq(topics.id, catPinned.id));
        await db.update(topics).set({ isPinned: true, isPinnedGlobal: true, lastPostAt: new Date('2026-12-02T00:00:00Z') })
            .where(eq(topics.id, globalPinned.id));
        await db.update(topics).set({ lastPostAt: new Date('2026-12-10T00:00:00Z') })
            .where(eq(topics.id, newestRegular.id));

        // All Discussions: Global Pin first, then Newest Regular, then Category Pin (by activity).
        const allList = await listForumTopics(db, member!.id);
        expect(allList.topics.map((t) => t.title)).toEqual([
            'Global Pinned Announcement',
            'Newest Regular Topic',
            'Category Pinned Old Topic',
        ]);

        // Inside Category A: Category Pin stays at the top ahead of Newest Regular!
        const catAList = await listForumTopics(db, member!.id, { categorySlug: catA.slug });
        expect(catAList.topics.map((t) => t.title)).toEqual([
            'Category Pinned Old Topic',
            'Newest Regular Topic',
        ]);
    });

    test('staff can restore a hidden reply and permanently delete a reply with R2 cleanup', async () => {
        const { db } = createTestDb();
        const [member] = await db.insert(users)
            .values({ email: 'cleanup-test@example.com', fullName: 'Jane Smith', displayName: 'Jane Smith', isMember: true })
            .returning();
        const { categories } = await listForumCategories(db);
        const { topic } = await createForumTopic(db, member!.id, {
            categoryId: categories[0]!.id,
            title: 'Cleanup test topic',
            bodyMarkdown: 'Shared image: ![Shared](/api/media/forum/1/shared.png)',
        });

        const reply = await createForumReply(db, topic.id, member!.id, {
            bodyMarkdown: 'Unique ![Pic](/api/media/forum/1/unique.jpg) and [Notes](/api/media/forum/docs/1/slides.pdf) and ![Shared](/api/media/forum/1/shared.png)',
            imageKey: 'forum/1/legacy.png',
        });

        expect(extractMediaKeysFromPost(reply).sort()).toEqual([
            'forum/1/legacy.png',
            'forum/1/shared.png',
            'forum/1/unique.jpg',
            'forum/docs/1/slides.pdf',
        ]);

        // Hide reply, then restore it -> replyCount comes back to 1.
        await db.update(posts).set({ isHidden: true }).where(eq(posts.id, reply.id));
        await db.update(topics).set({ replyCount: 0 }).where(eq(topics.id, topic.id));
        const restored = await restoreForumPost(db, reply.id);
        expect(restored).not.toBeNull();
        const afterRestore = await getForumTopic(db, topic.id, { id: member!.id, canModerate: false });
        expect(afterRestore!.topic.replyCount).toBe(1);
        expect(afterRestore!.posts).toHaveLength(2);

        // Permanently delete reply -> deletes only unreferenced R2 keys, keeps shared.png.
        const deletedFromR2: string[] = [];
        const fakeBucket = { delete: async (key: string | string[]) => { deletedFromR2.push(...(Array.isArray(key) ? key : [key])); } };
        const result = await permanentlyDeleteForumPost(db, reply.id, fakeBucket);
        expect(result!.topicDeleted).toBe(false);
        expect(deletedFromR2.sort()).toEqual([
            'forum/1/legacy.png',
            'forum/1/unique.jpg',
            'forum/docs/1/slides.pdf',
        ]);

        const afterPermDelete = await getForumTopic(db, topic.id, { id: member!.id, canModerate: true });
        expect(afterPermDelete!.topic.replyCount).toBe(0);
        expect(afterPermDelete!.posts).toHaveLength(1);
    });
});
