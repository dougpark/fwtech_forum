<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, EyeOff, Lock, Pencil, Pin, RotateCcw, Send, ThumbsUp, Trash2, Unlock } from 'lucide-vue-next';
import PostComposer from '../components/forum/PostComposer.vue';
import MarkdownPreview from '../components/common/MarkdownPreview.vue';
import ImageLightbox, { type LightboxImage } from '../components/common/ImageLightbox.vue';
import { categoryBadgeClass, formatRelativeTime } from '../components/forum/categoryIcons';
import { formatMentionsForMarkdown } from '../lib/mentions';

interface TopicDetail {
  id: number;
  title: string;
  categoryId: number;
  categorySlug: string;
  categoryName: string;
  categoryColor: string;
  authorId: number;
  authorName: string;
  isPinned: boolean;
  isPinnedGlobal: boolean;
  isLocked: boolean;
  isHidden: boolean;
  replyCount: number;
  likeCount: number;
  createdAt: string | null;
  lastPostAt: string | null;
  canModerate: boolean;
}

interface PostItem {
  id: number;
  topicId: number;
  authorId: number;
  authorName: string;
  bodyMarkdown: string;
  imageUrl: string | null;
  isOpeningPost: boolean;
  isHidden: boolean;
  likeCount: number;
  likedByMe: boolean;
  canEdit: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

interface CategoryOption {
  id: number;
  name: string;
}

const route = useRoute();
const router = useRouter();

const topic = ref<TopicDetail | null>(null);
const posts = ref<PostItem[]>([]);
const categoryOptions = ref<CategoryOption[]>([]);
const isLoading = ref(true);
const error = ref('');

// Reply composer
const replyBody = ref('');
const replyImageKey = ref<string | null>(null);
const isReplying = ref(false);
const replyError = ref('');

// Inline edit state
const editingPostId = ref<number | null>(null);
const editTitle = ref('');
const editBody = ref('');
const isSavingEdit = ref(false);

// Lightbox for legacy single-attachment imageUrl
const attachmentLightboxOpen = ref(false);
const attachmentLightboxImages = ref<LightboxImage[]>([]);

function openAttachmentLightbox(url: string) {
  attachmentLightboxImages.value = [{ src: url, alt: 'Attached photo' }];
  attachmentLightboxOpen.value = true;
}

function formatPostSource(source: string): string {
  return formatMentionsForMarkdown(source);
}

function wasEdited(post: PostItem): boolean {
  if (!post.createdAt || !post.updatedAt) return false;
  return new Date(post.updatedAt).getTime() - new Date(post.createdAt).getTime() > 5_000;
}

async function loadTopic() {
  isLoading.value = true;
  error.value = '';
  try {
    const response = await fetch(`/api/forum/topics/${route.params.id}`);
    const data = await response.json() as { error?: string; topic?: TopicDetail; posts?: PostItem[] };
    if (!response.ok || !data.topic) throw new Error(data.error ?? 'Discussion not found.');
    topic.value = data.topic;
    posts.value = data.posts ?? [];
    if (data.topic.canModerate && !categoryOptions.value.length) {
      const catResp = await fetch('/api/forum/categories');
      if (catResp.ok) {
        const catData = await catResp.json() as { categories: CategoryOption[] };
        categoryOptions.value = catData.categories;
      }
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to load discussion.';
  } finally {
    isLoading.value = false;
  }
}

async function submitReply() {
  if (!topic.value) return;
  isReplying.value = true;
  replyError.value = '';
  try {
    const response = await fetch(`/api/forum/topics/${topic.value.id}/replies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bodyMarkdown: replyBody.value, imageKey: replyImageKey.value }),
    });
    const data = await response.json() as PostItem & { error?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to post reply.');
    posts.value.push(data);
    topic.value.replyCount += 1;
    replyBody.value = '';
    replyImageKey.value = null;
  } catch (err) {
    replyError.value = err instanceof Error ? err.message : 'Unable to post reply.';
  } finally {
    isReplying.value = false;
  }
}

async function toggleLike(post: PostItem) {
  const response = await fetch(`/api/forum/posts/${post.id}/like`, { method: 'POST' });
  if (!response.ok) return;
  const data = await response.json() as { liked: boolean; postLikeCount: number; topicLikeCount: number };
  post.likedByMe = data.liked;
  post.likeCount = data.postLikeCount;
  if (topic.value) topic.value.likeCount = data.topicLikeCount;
}

function startEdit(post: PostItem) {
  editingPostId.value = post.id;
  editBody.value = post.bodyMarkdown;
  editTitle.value = post.isOpeningPost && topic.value ? topic.value.title : '';
}

async function saveEdit(post: PostItem) {
  isSavingEdit.value = true;
  error.value = '';
  try {
    const payload: { bodyMarkdown: string; title?: string } = { bodyMarkdown: editBody.value };
    if (post.isOpeningPost) payload.title = editTitle.value;
    const response = await fetch(`/api/forum/posts/${post.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json() as { error?: string; bodyMarkdown?: string; updatedAt?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to save changes.');
    post.bodyMarkdown = data.bodyMarkdown ?? editBody.value;
    post.updatedAt = data.updatedAt ?? new Date().toISOString();
    if (post.isOpeningPost && topic.value) topic.value.title = editTitle.value.trim();
    editingPostId.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to save changes.';
  } finally {
    isSavingEdit.value = false;
  }
}

async function hidePost(post: PostItem) {
  const promptText = post.isOpeningPost
    ? 'Hide this entire discussion? Members will no longer see it.'
    : (topic.value?.canModerate ? 'Hide this reply from members? You can restore or permanently delete it afterward.' : 'Remove this reply?');
  if (!confirm(promptText)) return;
  const response = await fetch(`/api/forum/posts/${post.id}`, { method: 'DELETE' });
  const data = await response.json() as { error?: string; topicHidden?: boolean };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to remove post.';
    return;
  }
  if (data.topicHidden && !topic.value?.canModerate) {
    await router.replace('/forum');
    return;
  }
  if (topic.value?.canModerate) {
    post.isHidden = true;
    if (data.topicHidden) topic.value.isHidden = true;
    else topic.value.replyCount = Math.max(0, topic.value.replyCount - 1);
  } else {
    posts.value = posts.value.filter((p) => p.id !== post.id);
    if (topic.value) topic.value.replyCount = Math.max(0, topic.value.replyCount - 1);
  }
}

async function restorePost(post: PostItem) {
  const response = await fetch(`/api/forum/posts/${post.id}/restore`, { method: 'POST' });
  const data = await response.json() as { error?: string; topicRestored?: boolean };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to restore post.';
    return;
  }
  post.isHidden = false;
  if (topic.value) {
    if (data.topicRestored) topic.value.isHidden = false;
    else topic.value.replyCount += 1;
  }
}

async function permanentlyDeletePost(post: PostItem) {
  const promptText = post.isOpeningPost
    ? 'Permanently delete this entire discussion, all its replies, and all attached photos/PDFs? This cannot be undone.'
    : 'Permanently delete this reply and remove its attached photos/PDFs from storage? This cannot be undone.';
  if (!confirm(promptText)) return;
  const response = await fetch(`/api/forum/posts/${post.id}?permanent=1`, { method: 'DELETE' });
  const data = await response.json() as { error?: string; topicDeleted?: boolean };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to permanently delete post.';
    return;
  }
  if (data.topicDeleted) {
    await router.replace('/forum');
    return;
  }
  posts.value = posts.value.filter((p) => p.id !== post.id);
  if (topic.value && !post.isHidden) {
    topic.value.replyCount = Math.max(0, topic.value.replyCount - 1);
  }
}

async function moderate(updates: { isPinned?: boolean; isPinnedGlobal?: boolean; isLocked?: boolean; isHidden?: boolean; categoryId?: number }) {
  if (!topic.value) return;
  const response = await fetch(`/api/forum/topics/${topic.value.id}/moderate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!response.ok) return;
  await loadTopic();
}

function pinScopeOf(item: TopicDetail): 'none' | 'category' | 'global' {
  if (item.isPinnedGlobal) return 'global';
  if (item.isPinned) return 'category';
  return 'none';
}

function setPinScope(scope: string) {
  if (scope === 'global') moderate({ isPinned: true, isPinnedGlobal: true });
  else if (scope === 'category') moderate({ isPinned: true, isPinnedGlobal: false });
  else moderate({ isPinned: false, isPinnedGlobal: false });
}

onMounted(loadTopic);
</script>

<template>
  <section class="mx-auto max-w-3xl space-y-6">
    <div>
      <RouterLink
        :to="topic ? `/forum?category=${encodeURIComponent(topic.categorySlug)}` : '/forum'"
        class="inline-flex items-center gap-1.5 text-sm font-medium text-content-muted hover:text-accent"
      >
        <ArrowLeft class="h-4 w-4" />
        Back to {{ topic ? topic.categoryName : 'Forum' }}
      </RouterLink>
    </div>

    <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
    <p v-else-if="isLoading" class="rounded-2xl border border-theme-border bg-surface p-8 text-center text-content-muted">
      Loading discussion...
    </p>

    <template v-else-if="topic">
      <!-- Topic Header -->
      <header class="space-y-3 rounded-3xl border border-theme-border bg-surface p-6 shadow-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="rounded-full px-3 py-1 text-xs font-medium" :class="categoryBadgeClass(topic.categoryColor)">
            {{ topic.categoryName }}
          </span>
          <span v-if="topic.isPinnedGlobal" class="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-accent">
            <Pin class="h-3 w-3" /> Pinned Globally
          </span>
          <span v-else-if="topic.isPinned" class="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent">
            <Pin class="h-3 w-3" /> Pinned in Category
          </span>
          <span v-if="topic.isLocked" class="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2.5 py-0.5 text-xs font-medium text-warning">
            <Lock class="h-3 w-3" /> Locked
          </span>
          <span v-if="topic.isHidden" class="inline-flex items-center gap-1 rounded-full bg-danger-subtle px-2.5 py-0.5 text-xs font-medium text-danger">
            <EyeOff class="h-3 w-3" /> Hidden
          </span>
        </div>

        <h1 class="text-2xl font-semibold tracking-tight text-content sm:text-3xl">{{ topic.title }}</h1>
        <p class="text-sm text-content-muted">
          Started by <RouterLink :to="`/members/${topic.authorId}`" class="font-medium text-content hover:text-accent hover:underline">{{ topic.authorName }}</RouterLink>
          · {{ formatRelativeTime(topic.createdAt) }}
          · {{ topic.replyCount }} {{ topic.replyCount === 1 ? 'reply' : 'replies' }}
        </p>

        <!-- Moderator Controls -->
        <div v-if="topic.canModerate" class="flex flex-wrap items-center gap-2 border-t border-theme-border pt-4">
          <select
            :value="pinScopeOf(topic)"
            aria-label="Pin status"
            class="rounded-full border border-theme-border bg-surface px-3 py-1.5 text-xs font-medium text-content focus:border-accent focus:outline-none"
            @change="setPinScope(($event.target as HTMLSelectElement).value)"
          >
            <option value="none">Pin: None</option>
            <option value="category">Pin: Category only</option>
            <option value="global">Pin: All Discussions (Global)</option>
          </select>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full border border-theme-border px-3 py-1.5 text-xs font-medium text-content hover:bg-app-bg"
            @click="moderate({ isLocked: !topic.isLocked })"
          >
            <component :is="topic.isLocked ? Unlock : Lock" class="h-3.5 w-3.5" />
            {{ topic.isLocked ? 'Unlock' : 'Lock' }}
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full border border-theme-border px-3 py-1.5 text-xs font-medium text-content hover:bg-app-bg"
            @click="moderate({ isHidden: !topic.isHidden })"
          >
            <EyeOff class="h-3.5 w-3.5" />
            {{ topic.isHidden ? 'Restore' : 'Hide' }}
          </button>
          <select
            v-if="categoryOptions.length"
            :value="topic.categoryId"
            aria-label="Move to category"
            class="rounded-full border border-theme-border bg-surface px-3 py-1.5 text-xs font-medium text-content focus:border-accent focus:outline-none"
            @change="moderate({ categoryId: Number(($event.target as HTMLSelectElement).value) })"
          >
            <option v-for="cat in categoryOptions" :key="cat.id" :value="cat.id">Move: {{ cat.name }}</option>
          </select>
        </div>
      </header>

      <!-- Posts (Opening post + chronological replies) -->
      <div class="space-y-4">
        <article
          v-for="post in posts"
          :key="post.id"
          class="rounded-2xl border border-theme-border bg-surface p-5 shadow-xs sm:p-6"
          :class="{ 'opacity-60': post.isHidden }"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-theme-border pb-3">
            <div class="text-sm">
              <RouterLink :to="`/members/${post.authorId}`" class="font-semibold text-content hover:text-accent hover:underline">{{ post.authorName }}</RouterLink>
              <span class="text-content-muted"> · {{ formatRelativeTime(post.createdAt) }}</span>
              <span v-if="wasEdited(post)" class="text-xs text-content-muted"> (edited)</span>
              <span v-if="post.isHidden" class="ml-2 rounded-full bg-danger-subtle px-2 py-0.5 text-xs text-danger">Hidden</span>
            </div>

            <div v-if="post.canEdit && editingPostId !== post.id" class="flex flex-wrap items-center gap-1">
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-content-muted hover:bg-app-bg hover:text-content"
                @click="startEdit(post)"
              >
                <Pencil class="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                v-if="!post.isHidden"
                type="button"
                class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger-subtle"
                @click="hidePost(post)"
              >
                <component :is="topic.canModerate ? EyeOff : Trash2" class="h-3.5 w-3.5" />
                {{ topic.canModerate ? 'Hide' : 'Delete' }}
              </button>
              <template v-else-if="topic.canModerate">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent/10"
                  @click="restorePost(post)"
                >
                  <RotateCcw class="h-3.5 w-3.5" />
                  Restore
                </button>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger-subtle"
                  @click="permanentlyDeletePost(post)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  Delete Permanently
                </button>
              </template>
            </div>
          </div>

          <!-- Inline Edit Form -->
          <form v-if="editingPostId === post.id" class="mt-4 space-y-3" @submit.prevent="saveEdit(post)">
            <label v-if="post.isOpeningPost" class="block text-sm font-medium text-content">
              Title
              <input
                v-model="editTitle"
                type="text"
                required
                minlength="3"
                maxlength="160"
                class="mt-1 w-full rounded-xl border border-theme-border bg-surface px-3 py-2 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
              />
            </label>
            <PostComposer v-model="editBody" :allow-pdf="topic.canModerate" :rows="5" />
            <div class="flex justify-end gap-2">
              <button
                type="button"
                class="rounded-full border border-theme-border px-4 py-2 text-sm font-medium hover:bg-app-bg"
                @click="editingPostId = null"
              >
                Cancel
              </button>
              <button
                type="submit"
                :disabled="isSavingEdit"
                class="rounded-full bg-accent px-5 py-2 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
              >
                {{ isSavingEdit ? 'Saving...' : 'Save changes' }}
              </button>
            </div>
          </form>

          <!-- Post Content -->
          <template v-else>
            <MarkdownPreview class="mt-4 text-base text-content" :source="formatPostSource(post.bodyMarkdown)" />
            <div v-if="post.imageUrl" class="mt-4">
              <button type="button" class="inline-block cursor-zoom-in" @click="openAttachmentLightbox(post.imageUrl)">
                <img
                  :src="post.imageUrl"
                  alt="Attached photo"
                  class="max-h-96 rounded-xl border border-theme-border object-contain"
                />
              </button>
            </div>

            <div class="mt-4 flex items-center gap-3 pt-2">
              <button
                type="button"
                class="inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors"
                :class="post.likedByMe
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-theme-border bg-app-bg/50 text-content-muted hover:text-content'"
                @click="toggleLike(post)"
              >
                <ThumbsUp class="h-4 w-4" />
                <span>{{ post.likeCount }}</span>
              </button>
            </div>
          </template>
        </article>
      </div>

      <!-- Reply Composer -->
      <div v-if="!topic.isLocked || topic.canModerate" class="rounded-3xl border border-theme-border bg-surface p-5 shadow-xs sm:p-6">
        <h2 class="text-lg font-semibold text-content">Post a Reply</h2>
        <form class="mt-4 space-y-4" @submit.prevent="submitReply">
          <PostComposer
            v-model="replyBody"
            v-model:image-key="replyImageKey"
            :allow-pdf="topic.canModerate"
            placeholder="Write a helpful reply..."
            :rows="4"
          />
          <p v-if="replyError" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ replyError }}</p>
          <div class="flex justify-end">
            <button
              type="submit"
              :disabled="isReplying || !replyBody.trim()"
              class="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
            >
              <Send class="h-4 w-4" />
              {{ isReplying ? 'Posting...' : 'Post Reply' }}
            </button>
          </div>
        </form>
      </div>
      <p v-else class="rounded-2xl border border-theme-border bg-surface p-5 text-center text-sm text-content-muted">
        This discussion is locked and no longer accepting new replies.
      </p>
    </template>

    <ImageLightbox
      :open="attachmentLightboxOpen"
      :images="attachmentLightboxImages"
      :initial-index="0"
      @close="attachmentLightboxOpen = false"
    />
  </section>
</template>
