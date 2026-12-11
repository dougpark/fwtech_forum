<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { AtSign, Bell, CheckCheck, MessageCircle } from 'lucide-vue-next';
import { formatRelativeTime } from '../components/forum/categoryIcons';

interface NotificationItem {
  id: number;
  type: 'reply' | 'mention' | 'like';
  topicId: number | null;
  postId: number | null;
  topicTitle: string;
  actorId: number | null;
  actorName: string;
  isRead: boolean;
  createdAt: string | null;
}

const router = useRouter();
const items = ref<NotificationItem[]>([]);
const isLoading = ref(true);
const error = ref('');

async function loadNotifications() {
  isLoading.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/notifications');
    if (!response.ok) throw new Error('Unable to load notifications.');
    items.value = await response.json() as NotificationItem[];
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to load notifications.';
  } finally {
    isLoading.value = false;
  }
}

async function openNotification(item: NotificationItem) {
  if (!item.isRead) {
    await fetch(`/api/notifications/${item.id}/read`, { method: 'POST' });
    item.isRead = true;
  }
  if (item.topicId) {
    await router.push(`/forum/topics/${item.topicId}`);
  }
}

async function markAllRead() {
  const response = await fetch('/api/notifications/read-all', { method: 'POST' });
  if (response.ok) {
    items.value = items.value.map((item) => ({ ...item, isRead: true }));
  }
}

function descriptionOf(item: NotificationItem): string {
  if (item.type === 'mention') return `mentioned you in "${item.topicTitle}"`;
  return `replied to "${item.topicTitle}"`;
}

onMounted(loadNotifications);
</script>

<template>
  <section class="mx-auto max-w-2xl space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-2xl font-semibold tracking-tight text-content">Notifications</h2>
        <p class="mt-1 text-sm text-content-muted">Replies to your discussions and places where members mentioned you.</p>
      </div>
      <button
        v-if="items.some((i) => !i.isRead)"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full border border-theme-border bg-surface px-4 py-2 text-sm font-medium text-content hover:bg-app-bg"
        @click="markAllRead"
      >
        <CheckCheck class="h-4 w-4 text-accent" />
        Mark all read
      </button>
    </div>

    <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
    <p v-else-if="isLoading" class="rounded-2xl border border-theme-border bg-surface p-8 text-center text-content-muted">
      Loading notifications...
    </p>
    <div v-else-if="!items.length" class="rounded-3xl border border-theme-border bg-surface p-8 text-center shadow-xs">
      <Bell class="mx-auto h-8 w-8 text-content-muted" />
      <p class="mt-3 font-medium text-content">No notifications yet</p>
      <p class="mt-1 text-sm text-content-muted">When someone replies to your topic or mentions you, it will appear here.</p>
    </div>
    <div v-else class="divide-y divide-theme-border overflow-hidden rounded-3xl border border-theme-border bg-surface shadow-xs">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-app-bg/60 sm:p-5"
        :class="{ 'bg-accent/5': !item.isRead }"
        @click="openNotification(item)"
      >
        <div
          class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          :class="item.type === 'mention' ? 'bg-accent/15 text-accent' : 'bg-success-subtle text-success'"
        >
          <AtSign v-if="item.type === 'mention'" class="h-4 w-4" />
          <MessageCircle v-else class="h-4 w-4" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm text-content">
            <strong class="font-semibold">{{ item.actorName }}</strong>
            {{ ' ' }}{{ descriptionOf(item) }}
          </p>
          <p class="mt-1 text-xs text-content-muted">{{ formatRelativeTime(item.createdAt) }}</p>
        </div>
        <span v-if="!item.isRead" class="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-accent" aria-label="Unread" />
      </button>
    </div>
  </section>
</template>
