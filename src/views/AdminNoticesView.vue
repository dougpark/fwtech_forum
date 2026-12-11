<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Pencil, Pin, Plus, Trash2 } from 'lucide-vue-next';

interface NoticeItem {
  id: number;
  title: string;
  bodyMarkdown: string;
  isPinned: boolean;
  isPublished: boolean;
  expiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  authorName: string;
}

const notices = ref<NoticeItem[]>([]);
const isLoading = ref(false);
const isSaving = ref(false);
const error = ref('');
const message = ref('');

const editingId = ref<number | null>(null);
const title = ref('');
const bodyMarkdown = ref('');
const isPinned = ref(false);
const isPublished = ref(true);
const expiresAt = ref('');

function resetForm() {
  editingId.value = null;
  title.value = '';
  bodyMarkdown.value = '';
  isPinned.value = false;
  isPublished.value = true;
  expiresAt.value = '';
}

function startEdit(item: NoticeItem) {
  editingId.value = item.id;
  title.value = item.title;
  bodyMarkdown.value = item.bodyMarkdown;
  isPinned.value = item.isPinned;
  isPublished.value = item.isPublished;
  expiresAt.value = item.expiresAt ? new Date(item.expiresAt).toISOString().slice(0, 10) : '';
  error.value = '';
  message.value = '';
}

async function loadNotices() {
  isLoading.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/admin/notices');
    if (!response.ok) throw new Error('Unable to load notices.');
    notices.value = await response.json() as NoticeItem[];
  } catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : 'Unable to load notices.';
  } finally {
    isLoading.value = false;
  }
}

async function saveNotice() {
  isSaving.value = true;
  error.value = '';
  message.value = '';
  try {
    const payload = {
      title: title.value,
      bodyMarkdown: bodyMarkdown.value,
      isPinned: isPinned.value,
      isPublished: isPublished.value,
      expiresAt: expiresAt.value ? new Date(`${expiresAt.value}T23:59:59`).toISOString() : null,
    };
    const isEdit = editingId.value !== null;
    const url = isEdit ? `/api/admin/notices/${editingId.value}` : '/api/admin/notices';
    const response = await fetch(url, {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json() as NoticeItem & { error?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to save notice.');
    resetForm();
    message.value = isEdit ? 'Notice updated.' : 'Notice created.';
    await loadNotices();
  } catch (saveError) {
    error.value = saveError instanceof Error ? saveError.message : 'Unable to save notice.';
  } finally {
    isSaving.value = false;
  }
}

async function toggleField(item: NoticeItem, field: 'isPinned' | 'isPublished') {
  error.value = '';
  message.value = '';
  const response = await fetch(`/api/admin/notices/${item.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ [field]: !item[field] }),
  });
  const data = await response.json() as { error?: string };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to update notice.';
    return;
  }
  await loadNotices();
}

async function deleteNotice(item: NoticeItem) {
  if (!confirm(`Delete notice "${item.title}"?`)) return;
  error.value = '';
  message.value = '';
  const response = await fetch(`/api/admin/notices/${item.id}`, { method: 'DELETE' });
  const data = await response.json() as { error?: string };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to delete notice.';
    return;
  }
  if (editingId.value === item.id) resetForm();
  notices.value = notices.value.filter((entry) => entry.id !== item.id);
  message.value = 'Notice deleted.';
}

function statusOf(item: NoticeItem): { label: string; cls: string } {
  if (!item.isPublished) return { label: 'Draft', cls: 'bg-app-bg text-content-muted' };
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()) {
    return { label: 'Expired', cls: 'bg-warning-subtle text-warning' };
  }
  return { label: 'Published', cls: 'bg-success-subtle text-success' };
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
}

onMounted(loadNotices);
</script>

<template>
  <section class="space-y-8">
    <div>
      <h2 class="text-2xl font-semibold tracking-tight">Notices</h2>
      <p class="mt-2 text-content-muted">Post announcements and reminders that appear on the member Home page.</p>
    </div>

    <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
    <p v-if="message" class="rounded-xl bg-success-subtle p-3 text-sm text-success">{{ message }}</p>

    <form class="space-y-4 rounded-3xl border border-theme-border bg-app-bg/50 p-5" @submit.prevent="saveNotice">
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-base font-semibold text-content">
          {{ editingId !== null ? 'Edit notice' : 'New notice' }}
        </h3>
        <button
          v-if="editingId !== null"
          type="button"
          class="text-sm font-medium text-content-muted hover:text-content"
          @click="resetForm"
        >
          Cancel edit
        </button>
      </div>

      <label class="block text-sm font-medium text-content">
        Title
        <input
          v-model="title"
          type="text"
          required
          maxlength="160"
          placeholder="e.g. Next Lecture: Password Managers on Tuesday at 2 PM"
          class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
        />
      </label>

      <label class="block text-sm font-medium text-content">
        Details
        <textarea
          v-model="bodyMarkdown"
          rows="4"
          required
          maxlength="10000"
          placeholder="Write your announcement here. Plain text or basic Markdown links and bullet lists work."
          class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
        />
      </label>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
        <label class="block text-sm font-medium text-content">
          Expires on <span class="font-normal text-content-muted">(optional)</span>
          <input
            v-model="expiresAt"
            type="date"
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
          />
        </label>
        <div class="flex flex-wrap items-center gap-5 pb-2">
          <label class="inline-flex items-center gap-2 text-sm text-content">
            <input v-model="isPinned" type="checkbox" class="h-4 w-4 rounded border-theme-border accent-accent" />
            Pin to top
          </label>
          <label class="inline-flex items-center gap-2 text-sm text-content">
            <input v-model="isPublished" type="checkbox" class="h-4 w-4 rounded border-theme-border accent-accent" />
            Published
          </label>
        </div>
      </div>

      <div>
        <button
          type="submit"
          :disabled="isSaving"
          class="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
        >
          <Plus v-if="editingId === null" class="h-4 w-4" />
          {{ isSaving ? 'Saving...' : (editingId !== null ? 'Save changes' : 'Post notice') }}
        </button>
      </div>
    </form>

    <div class="space-y-3">
      <p v-if="isLoading" class="text-sm text-content-muted">Loading notices...</p>
      <p v-else-if="!notices.length" class="rounded-3xl border border-theme-border bg-surface p-6 text-content-muted">
        No notices yet. Create one above to show announcements on the Home page.
      </p>
      <div v-for="item in notices" :key="item.id" class="rounded-3xl border border-theme-border bg-surface p-5 shadow-sm">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <Pin v-if="item.isPinned" class="h-4 w-4 shrink-0 text-accent" aria-label="Pinned" />
              <h4 class="font-semibold text-content">{{ item.title }}</h4>
              <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusOf(item).cls">
                {{ statusOf(item).label }}
              </span>
            </div>
            <p class="whitespace-pre-line text-sm text-content-muted">{{ item.bodyMarkdown }}</p>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-content-muted">
              <span>Posted by {{ item.authorName }}</span>
              <span>{{ formatDate(item.createdAt) }}</span>
              <span v-if="item.expiresAt">Expires {{ formatDate(item.expiresAt) }}</span>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-full border border-theme-border px-3 py-1.5 text-sm font-medium hover:bg-app-bg"
              @click="startEdit(item)"
            >
              <Pencil class="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              class="rounded-full border border-theme-border px-3 py-1.5 text-sm font-medium hover:bg-app-bg"
              @click="toggleField(item, 'isPinned')"
            >
              {{ item.isPinned ? 'Unpin' : 'Pin' }}
            </button>
            <button
              type="button"
              class="rounded-full border border-theme-border px-3 py-1.5 text-sm font-medium hover:bg-app-bg"
              @click="toggleField(item, 'isPublished')"
            >
              {{ item.isPublished ? 'Unpublish' : 'Publish' }}
            </button>
            <button
              type="button"
              class="rounded-full p-2 text-danger hover:bg-danger-subtle"
              aria-label="Delete notice"
              title="Delete notice"
              @click="deleteNotice(item)"
            >
              <Trash2 class="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
