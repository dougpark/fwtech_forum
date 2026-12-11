<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ArrowRight, LifeBuoy, Megaphone, MessageSquare, Pin } from 'lucide-vue-next';
import { useSiteSettings } from '../composables/useSiteSettings';
import { createMarkdownRenderer } from '../lib/markdown';
import { sanitizeHtml } from '../lib/sanitize';

interface ActiveNotice {
  id: number;
  title: string;
  bodyMarkdown: string;
  isPinned: boolean;
  createdAt: string | null;
  authorName: string;
}

const { siteName } = useSiteSettings();
const notices = ref<ActiveNotice[]>([]);
const isLoadingNotices = ref(true);
const md = createMarkdownRenderer();

function renderMarkdown(source: string): string {
  return sanitizeHtml(md.render(source));
}

function formatDate(value: string | null): string {
  if (!value) return '';
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

onMounted(async () => {
  try {
    const response = await fetch('/api/notices');
    if (response.ok) notices.value = await response.json() as ActiveNotice[];
  } catch {
    // Non-critical: Home still renders Forum & Help cards cleanly.
  } finally {
    isLoadingNotices.value = false;
  }
});
</script>

<template>
  <section class="space-y-8 py-4 sm:py-8">
    <div>
      <h2 class="mt-2 text-3xl font-semibold tracking-tight text-content">Welcome to {{ siteName }}</h2>
      <p class="mt-2 max-w-2xl text-base text-content-muted">
        Discussion &amp; Lifelong Learning — an independent Fort Worth community for curious minds.
      </p>
    </div>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <!-- Primary Forum Entry Card -->
      <RouterLink
        to="/forum"
        class="group flex flex-col justify-between rounded-3xl border border-theme-border bg-surface p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-accent/40 lg:col-span-2"
      >
        <div class="flex items-start gap-4">
          <div class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <MessageSquare class="h-7 w-7" />
          </div>
          <div class="min-w-0">
            <h3 class="text-2xl font-semibold text-content transition-colors group-hover:text-accent">
              Enter the Forum
            </h3>
            <p class="mt-2 text-base text-content-muted">
              Continue conversations after lectures, ask everyday technology questions, share tips, and connect with fellow members at your own pace.
            </p>
          </div>
        </div>
        <div class="mt-6 flex items-center">
          <span class="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent transition-opacity group-hover:opacity-90">
            Browse Discussions
            <ArrowRight class="h-4 w-4" />
          </span>
        </div>
      </RouterLink>

      <!-- Help & Guides Card -->
      <RouterLink
        to="/help"
        class="group flex flex-col justify-between rounded-3xl border border-theme-border bg-surface p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-surface-hover hover:shadow-md focus:outline-none focus:ring-2 focus:ring-accent/40"
      >
        <div class="flex items-start gap-4">
          <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-success-subtle text-success">
            <LifeBuoy class="h-6 w-6" />
          </div>
          <div>
            <h3 class="text-xl font-semibold text-content transition-colors group-hover:text-accent">Help &amp; Guides</h3>
            <p class="mt-1.5 text-sm text-content-muted">
              Simple step-by-step guides for signing in, updating your display name, and using the forum.
            </p>
          </div>
        </div>
        <div class="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
          Open Help Center
          <ArrowRight class="h-4 w-4" />
        </div>
      </RouterLink>
    </div>

    <!-- Community Notices Card -->
    <div class="rounded-3xl border border-theme-border bg-surface p-6 shadow-sm">
      <div class="flex items-center gap-3">
        <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
          <Megaphone class="h-5 w-5" />
        </div>
        <div>
          <h3 class="text-xl font-semibold text-content">Community Notices</h3>
          <p class="text-sm text-content-muted">Upcoming lectures, announcements, and reminders.</p>
        </div>
      </div>

      <p v-if="isLoadingNotices" class="mt-5 text-sm text-content-muted">Loading notices...</p>
      <p v-else-if="!notices.length" class="mt-5 rounded-2xl bg-app-bg/60 p-4 text-sm text-content-muted">
        No community notices right now. Check back soon for upcoming lectures and updates.
      </p>
      <div v-else class="mt-5 divide-y divide-theme-border">
        <article v-for="notice in notices" :key="notice.id" class="py-4 first:pt-0 last:pb-0">
          <div class="flex flex-wrap items-center gap-2">
            <span
              v-if="notice.isPinned"
              class="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent"
            >
              <Pin class="h-3 w-3" />
              Pinned
            </span>
            <h4 class="text-lg font-semibold text-content">{{ notice.title }}</h4>
          </div>
          <div
            class="markdown-body mt-2 text-base text-content-muted"
            v-html="renderMarkdown(notice.bodyMarkdown)"
          />
          <p class="mt-2 text-xs text-content-muted">
            Posted by {{ notice.authorName }}<span v-if="notice.createdAt"> · {{ formatDate(notice.createdAt) }}</span>
          </p>
        </article>
      </div>
    </div>
  </section>
</template>
