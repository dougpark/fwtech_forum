<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Lock, MessageCircle, MessageSquare, Pin, Plus, Search, ThumbsUp, UserRound, X } from 'lucide-vue-next';
import ModalShell from '../components/ui/ModalShell.vue';
import PostComposer from '../components/forum/PostComposer.vue';
import { categoryBadgeClass, categoryIcon, formatRelativeTime } from '../components/forum/categoryIcons';

interface ForumCategory {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  icon: string;
  colorToken: string;
  topicCount: number;
}

interface ForumTopicItem {
  id: number;
  title: string;
  bodyPreview: string;
  categoryId?: number;
  categorySlug: string;
  categoryName: string;
  categoryColor: string;
  authorId: number;
  authorName: string;
  isPinned: boolean;
  isPinnedGlobal?: boolean;
  isLocked: boolean;
  replyCount: number;
  likeCount: number;
  isUnread?: boolean;
  createdAt: string | null;
  lastPostAt: string | null;
}

interface SearchMemberItem {
  id: number;
  displayName: string;
  bio: string | null;
}

const route = useRoute();
const router = useRouter();

const categories = ref<ForumCategory[]>([]);
const totalTopics = ref(0);
const topics = ref<ForumTopicItem[]>([]);
const searchMembers = ref<SearchMemberItem[]>([]);
const searchInput = ref('');
const activeSearchQuery = ref('');
const forumWelcome = ref('Independent community forum for lifelong learners in Fort Worth.');
const isStaff = ref(false);

const activeCategorySlug = ref<string>('');
const activeTab = ref<'latest' | 'top' | 'unread' | 'categories'>('latest');
const sortBy = ref<'activity' | 'newest' | 'likes'>('activity');
const page = ref(1);
const hasMore = ref(false);
const isLoading = ref(true);
const error = ref('');

// New Topic modal state
const isNewTopicOpen = ref(false);
const newCategoryId = ref<number | null>(null);
const newTitle = ref('');
const newBody = ref('');
const newImageKey = ref<string | null>(null);
const isCreating = ref(false);
const createError = ref('');

const activeCategory = computed(() =>
  categories.value.find((cat) => cat.slug === activeCategorySlug.value) ?? null
);

const headingTitle = computed(() => {
  if (activeSearchQuery.value) return `Search: "${activeSearchQuery.value}"`;
  if (activeTab.value === 'categories') return 'Categories';
  return activeCategory.value ? activeCategory.value.name : 'All Discussions';
});

async function loadCategories() {
  const response = await fetch('/api/forum/categories');
  if (!response.ok) return;
  const data = await response.json() as { categories: ForumCategory[]; totalTopics: number };
  categories.value = data.categories;
  totalTopics.value = data.totalTopics;
  if (!newCategoryId.value && data.categories.length) {
    newCategoryId.value = data.categories[0]!.id;
  }
}

async function loadWelcome() {
  try {
    const [settingsResp, meResp] = await Promise.all([fetch('/api/settings'), fetch('/api/auth/me')]);
    if (settingsResp.ok) {
      const data = await settingsResp.json() as { forumWelcome?: string };
      if (data.forumWelcome) forumWelcome.value = data.forumWelcome;
    }
    if (meResp.ok) {
      const me = await meResp.json() as { user?: { isOwner?: boolean; isAdmin?: boolean; isEditor?: boolean } };
      isStaff.value = Boolean(me.user?.isOwner || me.user?.isAdmin || me.user?.isEditor);
    }
  } catch {
    // Keep defaults
  }
}

async function loadTopics(append = false) {
  if (activeTab.value === 'categories' && !activeSearchQuery.value) return;
  isLoading.value = true;
  error.value = '';
  try {
    if (activeSearchQuery.value) {
      const params = new URLSearchParams({ q: activeSearchQuery.value });
      if (activeCategorySlug.value) params.set('category', activeCategorySlug.value);
      const response = await fetch(`/api/forum/search?${params.toString()}`);
      if (!response.ok) throw new Error('Unable to search forum.');
      const data = await response.json() as { topics: ForumTopicItem[]; members: SearchMemberItem[] };
      topics.value = data.topics;
      searchMembers.value = data.members;
      hasMore.value = false;
      return;
    }

    searchMembers.value = [];
    const params = new URLSearchParams({
      tab: activeTab.value,
      sort: sortBy.value,
      page: String(page.value),
    });
    if (activeCategorySlug.value) params.set('category', activeCategorySlug.value);
    const response = await fetch(`/api/forum/topics?${params.toString()}`);
    if (!response.ok) throw new Error('Unable to load discussions.');
    const data = await response.json() as { topics: ForumTopicItem[]; hasMore: boolean };
    topics.value = append ? [...topics.value, ...data.topics] : data.topics;
    hasMore.value = data.hasMore;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to load discussions.';
  } finally {
    isLoading.value = false;
  }
}

function submitSearch() {
  const q = searchInput.value.trim();
  activeSearchQuery.value = q;
  const query: Record<string, string> = {};
  if (activeCategorySlug.value) query.category = activeCategorySlug.value;
  if (q) query.q = q;
  router.replace({ query });
  loadTopics();
}

function clearSearch() {
  searchInput.value = '';
  activeSearchQuery.value = '';
  const query: Record<string, string> = {};
  if (activeCategorySlug.value) query.category = activeCategorySlug.value;
  router.replace({ query });
  loadTopics();
}

function selectCategory(slug: string) {
  activeCategorySlug.value = slug;
  if (activeTab.value === 'categories') activeTab.value = 'latest';
  page.value = 1;
  const query: Record<string, string> = {};
  if (slug) query.category = slug;
  if (activeSearchQuery.value) query.q = activeSearchQuery.value;
  router.replace({ query });
  loadTopics();
}

function selectTab(tab: 'latest' | 'top' | 'unread' | 'categories') {
  activeTab.value = tab;
  if (tab === 'top') sortBy.value = 'likes';
  else if (tab === 'latest' && sortBy.value === 'likes') sortBy.value = 'activity';
  page.value = 1;
  if (tab !== 'categories') loadTopics();
}

function openNewTopic() {
  createError.value = '';
  newTitle.value = '';
  newBody.value = '';
  newImageKey.value = null;
  if (activeCategory.value) {
    newCategoryId.value = activeCategory.value.id;
  } else if (categories.value.length) {
    newCategoryId.value = categories.value[0]!.id;
  }
  isNewTopicOpen.value = true;
}

async function submitNewTopic() {
  isCreating.value = true;
  createError.value = '';
  try {
    const response = await fetch('/api/forum/topics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        categoryId: newCategoryId.value,
        title: newTitle.value,
        bodyMarkdown: newBody.value,
        imageKey: newImageKey.value,
      }),
    });
    const data = await response.json() as { id?: number; error?: string };
    if (!response.ok || !data.id) throw new Error(data.error ?? 'Unable to create topic.');
    isNewTopicOpen.value = false;
    await router.push(`/forum/topics/${data.id}`);
  } catch (err) {
    createError.value = err instanceof Error ? err.message : 'Unable to create topic.';
  } finally {
    isCreating.value = false;
  }
}

function loadMore() {
  page.value += 1;
  loadTopics(true);
}

watch(sortBy, () => {
  page.value = 1;
  loadTopics();
});

watch(() => route.query.q, (nextQ) => {
  const q = typeof nextQ === 'string' ? nextQ.trim() : '';
  if (q !== activeSearchQuery.value) {
    activeSearchQuery.value = q;
    searchInput.value = q;
    loadTopics();
  }
});

function formatBookmarkletBody(rawUrl: string, rawTitle: string, rawQuote: string): string {
  const parts: string[] = [];
  const quote = rawQuote.trim();
  const url = rawUrl.trim();
  const title = rawTitle.trim();

  if (quote) {
    const quoted = quote
      .split(/\r?\n/)
      .map((line) => `> ${line}`)
      .join('\n');
    parts.push(quoted);
  }
  if (/^https?:\/\//i.test(url)) {
    const safeLabel = (title || url).replace(/[[\]]/g, '\\$&');
    parts.push(`Source: [${safeLabel}](${url})`);
  }
  return parts.length ? `${parts.join('\n\n')}\n\n` : '';
}

function applyNewTopicQuery() {
  if (route.query.new !== '1') return;
  const qTitle = typeof route.query.title === 'string' ? route.query.title.trim().slice(0, 160) : '';
  const qUrl = typeof route.query.url === 'string' ? route.query.url.trim() : '';
  const qQuote = typeof route.query.quote === 'string' ? route.query.quote.trim().slice(0, 2000) : '';

  openNewTopic();
  newTitle.value = qTitle;
  newBody.value = formatBookmarkletBody(qUrl, qTitle, qQuote);

  // Clean the URL so refreshing doesn't re-open the draft.
  const nextQuery: Record<string, string> = {};
  if (activeCategorySlug.value) nextQuery.category = activeCategorySlug.value;
  router.replace({ path: '/forum', query: nextQuery });
}

onMounted(async () => {
  if (typeof route.query.category === 'string') {
    activeCategorySlug.value = route.query.category;
  }
  if (typeof route.query.q === 'string' && route.query.q.trim()) {
    activeSearchQuery.value = route.query.q.trim();
    searchInput.value = activeSearchQuery.value;
  }
  await Promise.all([loadCategories(), loadWelcome()]);
  applyNewTopicQuery();
  await loadTopics();
});
</script>

<template>
  <section class="grid grid-cols-1 gap-6 lg:grid-cols-[15.5rem_minmax(0,1fr)]">
    <!-- Left Sidebar (Desktop) -->
    <aside class="hidden space-y-6 lg:block">
      <div class="space-y-1">
        <p class="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-content-muted">Categories</p>
        <button
          type="button"
          class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors"
          :class="!activeCategorySlug && activeTab !== 'categories'
            ? 'bg-surface text-content shadow-xs ring-1 ring-theme-border'
            : 'text-content-muted hover:bg-surface/70 hover:text-content'"
          @click="selectCategory('')"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <MessageSquare class="h-4 w-4 shrink-0 text-accent" />
            <span class="truncate">All Discussions</span>
          </span>
          <span class="text-xs font-semibold text-content-muted">{{ totalTopics }}</span>
        </button>

        <button
          v-for="cat in categories"
          :key="cat.id"
          type="button"
          class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors"
          :class="activeCategorySlug === cat.slug && activeTab !== 'categories'
            ? 'bg-surface text-content shadow-xs ring-1 ring-theme-border'
            : 'text-content-muted hover:bg-surface/70 hover:text-content'"
          @click="selectCategory(cat.slug)"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <component :is="categoryIcon(cat.icon)" class="h-4 w-4 shrink-0 text-content-muted" />
            <span class="truncate">{{ cat.name }}</span>
          </span>
          <span class="text-xs font-semibold text-content-muted">{{ cat.topicCount }}</span>
        </button>
      </div>

      <div class="rounded-2xl border border-theme-border bg-surface p-4 text-sm">
        <p class="text-content-muted">{{ forumWelcome }}</p>
        <div class="mt-3 border-t border-theme-border pt-3">
          <RouterLink to="/help" class="font-medium text-accent hover:underline">Help &amp; Guides</RouterLink>
        </div>
      </div>
    </aside>

    <!-- Main Content -->
    <div class="min-w-0 space-y-5">
      <!-- Mobile category chips -->
      <div class="flex gap-2 overflow-x-auto pb-1 lg:hidden">
        <button
          type="button"
          class="shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors"
          :class="!activeCategorySlug
            ? 'border-accent bg-accent text-on-accent'
            : 'border-theme-border bg-surface text-content-muted hover:text-content'"
          @click="selectCategory('')"
        >
          All ({{ totalTopics }})
        </button>
        <button
          v-for="cat in categories"
          :key="cat.id"
          type="button"
          class="shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors"
          :class="activeCategorySlug === cat.slug
            ? 'border-accent bg-accent text-on-accent'
            : 'border-theme-border bg-surface text-content-muted hover:text-content'"
          @click="selectCategory(cat.slug)"
        >
          {{ cat.name }} ({{ cat.topicCount }})
        </button>
      </div>

      <!-- Mobile search bar -->
      <form class="relative md:hidden" @submit.prevent="submitSearch">
        <Search class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-content-muted" />
        <input
          v-model="searchInput"
          type="search"
          placeholder="Search topics or members..."
          class="w-full rounded-xl border border-theme-border bg-surface py-2.5 pl-10 pr-9 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
        />
        <button
          v-if="searchInput"
          type="button"
          class="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-content-muted hover:text-content"
          aria-label="Clear search"
          @click="clearSearch"
        >
          <X class="h-4 w-4" />
        </button>
      </form>

      <!-- Heading & Action Bar -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-2xl font-semibold tracking-tight text-content">{{ headingTitle }}</h2>
            <button
              v-if="activeSearchQuery"
              type="button"
              class="inline-flex items-center gap-1 rounded-full border border-theme-border bg-surface px-3 py-1 text-xs font-medium text-content-muted hover:text-content"
              @click="clearSearch"
            >
              <X class="h-3.5 w-3.5" />
              Clear search
            </button>
          </div>
          <p v-if="activeCategory?.description && activeTab !== 'categories' && !activeSearchQuery" class="mt-1 text-sm text-content-muted">
            {{ activeCategory.description }}
          </p>
        </div>
        <button
          type="button"
          class="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent shadow-xs transition-opacity hover:opacity-90"
          @click="openNewTopic"
        >
          <Plus class="h-4 w-4" />
          New Topic
        </button>
      </div>

      <!-- Matching Members (during search) -->
      <div v-if="activeSearchQuery && searchMembers.length" class="space-y-2">
        <p class="text-xs font-semibold uppercase tracking-wider text-content-muted">Matching Members</p>
        <div class="flex flex-wrap gap-2">
          <RouterLink
            v-for="member in searchMembers"
            :key="member.id"
            :to="`/members/${member.id}`"
            class="inline-flex items-center gap-2 rounded-full border border-theme-border bg-surface px-3.5 py-2 text-sm font-medium text-content hover:border-accent/40 hover:text-accent"
          >
            <UserRound class="h-4 w-4 text-accent" />
            {{ member.displayName }}
          </RouterLink>
        </div>
      </div>

      <!-- Filter Tabs & Sort -->
      <div v-if="!activeSearchQuery" class="flex flex-wrap items-center justify-between gap-3">
        <div class="inline-flex rounded-xl border border-theme-border bg-surface p-1" role="tablist">
          <button
            v-for="tab in ([
              { id: 'latest', label: 'Latest' },
              { id: 'top', label: 'Top' },
              { id: 'unread', label: 'Unread' },
              { id: 'categories', label: 'Categories' },
            ] as const)"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            class="rounded-lg px-3 py-1.5 text-sm font-medium transition-colors"
            :class="activeTab === tab.id
              ? 'bg-app-bg text-content shadow-xs'
              : 'text-content-muted hover:text-content'"
            @click="selectTab(tab.id)"
          >
            {{ tab.label }}
          </button>
        </div>

        <label v-if="activeTab !== 'categories'" class="inline-flex items-center gap-2 text-sm text-content-muted">
          <span class="sr-only">Sort discussions</span>
          <select
            v-model="sortBy"
            class="rounded-xl border border-theme-border bg-surface px-3 py-2 text-sm font-medium text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          >
            <option value="activity">Sort by: Activity</option>
            <option value="newest">Sort by: Newest</option>
            <option value="likes">Sort by: Most Liked</option>
          </select>
        </label>
      </div>

      <!-- Categories Grid Tab -->
      <div v-if="activeTab === 'categories'" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          v-for="cat in categories"
          :key="cat.id"
          type="button"
          class="group rounded-2xl border border-theme-border bg-surface p-5 text-left shadow-xs transition-all hover:border-accent/40 hover:shadow-md"
          @click="selectCategory(cat.slug)"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <component :is="categoryIcon(cat.icon)" class="h-5 w-5" />
            </div>
            <span class="rounded-full bg-app-bg px-2.5 py-1 text-xs font-semibold text-content-muted">
              {{ cat.topicCount }} {{ cat.topicCount === 1 ? 'topic' : 'topics' }}
            </span>
          </div>
          <h3 class="mt-4 text-lg font-semibold text-content group-hover:text-accent">{{ cat.name }}</h3>
          <p v-if="cat.description" class="mt-1 text-sm text-content-muted">{{ cat.description }}</p>
        </button>
      </div>

      <!-- Topic List -->
      <template v-else>
        <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
        <p v-else-if="isLoading && !topics.length" class="rounded-2xl border border-theme-border bg-surface p-8 text-center text-content-muted">
          Loading discussions...
        </p>
        <div
          v-else-if="!topics.length"
          class="rounded-3xl border border-theme-border bg-surface p-8 text-center shadow-xs"
        >
          <p class="text-lg font-medium text-content">
            {{ activeTab === 'unread' ? 'You are all caught up!' : 'No discussions here yet.' }}
          </p>
          <p class="mt-1 text-sm text-content-muted">
            {{ activeTab === 'unread' ? 'Every topic in this view has been read.' : 'Be the first to start a conversation.' }}
          </p>
          <button
            v-if="activeTab !== 'unread'"
            type="button"
            class="mt-4 inline-flex items-center gap-1.5 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent hover:opacity-90"
            @click="openNewTopic"
          >
            <Plus class="h-4 w-4" />
            Start a Discussion
          </button>
        </div>

        <div v-else class="space-y-3">
          <RouterLink
            v-for="topic in topics"
            :key="topic.id"
            :to="`/forum/topics/${topic.id}`"
            class="group block rounded-xl border border-theme-border bg-surface p-4 shadow-xs transition-all hover:border-accent/40 hover:shadow-sm sm:p-5"
          >
            <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex flex-wrap items-center gap-2">
                  <Pin
                    v-if="topic.isPinnedGlobal || (activeCategorySlug && topic.isPinned)"
                    class="h-4 w-4 shrink-0 text-accent"
                    :aria-label="topic.isPinnedGlobal ? 'Pinned globally' : 'Pinned in category'"
                    :title="topic.isPinnedGlobal ? 'Pinned globally' : 'Pinned in category'"
                  />
                  <Lock v-if="topic.isLocked" class="h-4 w-4 shrink-0 text-content-muted" aria-label="Locked" />
                  <h3 class="text-base font-semibold text-content transition-colors group-hover:text-accent sm:text-lg">
                    {{ topic.title }}
                  </h3>
                  <span
                    class="rounded-full px-2.5 py-0.5 text-xs font-medium"
                    :class="categoryBadgeClass(topic.categoryColor)"
                  >
                    {{ topic.categoryName }}
                  </span>
                  <span
                    v-if="topic.isUnread"
                    class="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent"
                  >
                    New
                  </span>
                </div>
                <p class="text-sm text-content-muted">
                  <span>Started by <strong class="font-medium text-content">{{ topic.authorName }}</strong></span>
                  <span> · {{ formatRelativeTime(topic.lastPostAt || topic.createdAt) }}</span>
                  <span v-if="topic.bodyPreview"> · {{ topic.bodyPreview }}</span>
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-3 text-sm text-content-muted">
                <span class="inline-flex items-center gap-1.5 rounded-lg border border-theme-border bg-app-bg/60 px-2.5 py-1 font-medium text-content">
                  <ThumbsUp class="h-3.5 w-3.5 text-accent" />
                  {{ topic.likeCount }}
                </span>
                <span class="inline-flex items-center gap-1.5">
                  <MessageCircle class="h-4 w-4" />
                  {{ topic.replyCount }} {{ topic.replyCount === 1 ? 'reply' : 'replies' }}
                </span>
              </div>
            </div>
          </RouterLink>

          <div v-if="hasMore" class="pt-2 text-center">
            <button
              type="button"
              :disabled="isLoading"
              class="rounded-full border border-theme-border bg-surface px-5 py-2.5 text-sm font-medium text-content hover:bg-app-bg disabled:opacity-60"
              @click="loadMore"
            >
              {{ isLoading ? 'Loading...' : 'Load more discussions' }}
            </button>
          </div>
        </div>
      </template>
    </div>

    <!-- New Topic Modal -->
    <ModalShell v-if="isNewTopicOpen" title="Start a New Topic" @close="isNewTopicOpen = false">
      <form class="space-y-4" @submit.prevent="submitNewTopic">
        <label class="block text-sm font-medium text-content">
          Category
          <select
            v-model="newCategoryId"
            required
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          >
            <option v-for="cat in categories" :key="cat.id" :value="cat.id">{{ cat.name }}</option>
          </select>
        </label>

        <label class="block text-sm font-medium text-content">
          Title
          <input
            v-model="newTitle"
            type="text"
            required
            minlength="3"
            maxlength="160"
            placeholder="e.g. Recommendations for a simple home backup drive?"
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-4 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
        </label>

        <div>
          <span class="mb-1.5 block text-sm font-medium text-content">Message</span>
          <PostComposer
            v-model="newBody"
            v-model:image-key="newImageKey"
            :allow-pdf="isStaff"
            placeholder="Share your question, notes, or tips..."
            :rows="6"
          />
        </div>

        <p v-if="createError" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ createError }}</p>

        <div class="flex flex-wrap justify-end gap-3 pt-2">
          <button
            type="button"
            class="rounded-full border border-theme-border px-5 py-2.5 text-sm font-medium text-content hover:bg-app-bg"
            @click="isNewTopicOpen = false"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="isCreating"
            class="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
          >
            {{ isCreating ? 'Posting...' : 'Post Topic' }}
          </button>
        </div>
      </form>
    </ModalShell>
  </section>
</template>
