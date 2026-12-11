<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Archive, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-vue-next';
import { categoryBadgeClass, categoryIcon } from '../components/forum/categoryIcons';

interface CategoryItem {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  icon: string;
  colorToken: string;
  sortOrder: number;
  isArchived: boolean;
  topicCount: number;
}

const ICON_OPTIONS = [
  { value: 'presentation', label: 'Presentation (Lectures)' },
  { value: 'laptop', label: 'Laptop (Everyday Tech)' },
  { value: 'shield', label: 'Shield (Privacy & Security)' },
  { value: 'lightbulb', label: 'Lightbulb (Show & Tell)' },
  { value: 'message-square', label: 'Discussion Bubble' },
  { value: 'book-open', label: 'Book (Guides)' },
  { value: 'wrench', label: 'Wrench (Troubleshooting)' },
  { value: 'sparkles', label: 'Sparkles (AI & Ideas)' },
];

const COLOR_OPTIONS = [
  { value: 'accent', label: 'Teal (Accent)' },
  { value: 'success', label: 'Green' },
  { value: 'warning', label: 'Amber' },
  { value: 'danger', label: 'Red' },
];

const categories = ref<CategoryItem[]>([]);
const isLoading = ref(false);
const isSaving = ref(false);
const error = ref('');
const message = ref('');

const editingId = ref<number | null>(null);
const name = ref('');
const slug = ref('');
const description = ref('');
const icon = ref('message-square');
const colorToken = ref('accent');
const sortOrder = ref(10);

function resetForm() {
  editingId.value = null;
  name.value = '';
  slug.value = '';
  description.value = '';
  icon.value = 'message-square';
  colorToken.value = 'accent';
  sortOrder.value = (categories.value.length + 1) * 10;
}

function startEdit(cat: CategoryItem) {
  editingId.value = cat.id;
  name.value = cat.name;
  slug.value = cat.slug;
  description.value = cat.description ?? '';
  icon.value = cat.icon;
  colorToken.value = cat.colorToken;
  sortOrder.value = cat.sortOrder;
  error.value = '';
  message.value = '';
}

async function loadCategories() {
  isLoading.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/admin/categories');
    if (!response.ok) throw new Error('Unable to load categories.');
    categories.value = await response.json() as CategoryItem[];
    if (editingId.value === null) sortOrder.value = (categories.value.length + 1) * 10;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to load categories.';
  } finally {
    isLoading.value = false;
  }
}

async function saveCategory() {
  isSaving.value = true;
  error.value = '';
  message.value = '';
  try {
    const isEdit = editingId.value !== null;
    const url = isEdit ? `/api/admin/categories/${editingId.value}` : '/api/admin/categories';
    const response = await fetch(url, {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.value,
        slug: slug.value.trim() || undefined,
        description: description.value,
        icon: icon.value,
        colorToken: colorToken.value,
        sortOrder: Number(sortOrder.value),
      }),
    });
    const data = await response.json() as { error?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to save category.');
    resetForm();
    message.value = isEdit ? 'Category updated.' : 'Category created.';
    await loadCategories();
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to save category.';
  } finally {
    isSaving.value = false;
  }
}

async function toggleArchive(cat: CategoryItem) {
  error.value = '';
  message.value = '';
  const response = await fetch(`/api/admin/categories/${cat.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isArchived: !cat.isArchived }),
  });
  const data = await response.json() as { error?: string };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to update category.';
    return;
  }
  message.value = cat.isArchived ? `Restored "${cat.name}".` : `Archived "${cat.name}".`;
  await loadCategories();
}

async function deleteCategory(cat: CategoryItem) {
  if (!confirm(`Delete category "${cat.name}"?`)) return;
  error.value = '';
  message.value = '';
  const response = await fetch(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
  const data = await response.json() as { error?: string };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to delete category.';
    return;
  }
  if (editingId.value === cat.id) resetForm();
  message.value = `Deleted "${cat.name}".`;
  await loadCategories();
}

onMounted(loadCategories);
</script>

<template>
  <section class="space-y-8">
    <div>
      <h2 class="text-2xl font-semibold tracking-tight">Forum Categories</h2>
      <p class="mt-2 text-content-muted">Curate the discussion categories shown in the forum sidebar and topic composer.</p>
    </div>

    <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
    <p v-if="message" class="rounded-xl bg-success-subtle p-3 text-sm text-success">{{ message }}</p>

    <form class="space-y-4 rounded-3xl border border-theme-border bg-app-bg/50 p-5" @submit.prevent="saveCategory">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-base font-semibold text-content">
          {{ editingId !== null ? 'Edit category' : 'Add category' }}
        </h3>
        <button v-if="editingId !== null" type="button" class="text-sm text-content-muted hover:text-content" @click="resetForm">
          Cancel edit
        </button>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm font-medium text-content">
          Name
          <input v-model="name" type="text" required maxlength="80" placeholder="e.g. Everyday Tech" class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm" />
        </label>
        <label class="block text-sm font-medium text-content">
          URL Slug <span class="font-normal text-content-muted">(optional)</span>
          <input v-model="slug" type="text" maxlength="60" placeholder="auto-generated-from-name" class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm" />
        </label>
        <label class="block text-sm font-medium text-content sm:col-span-2">
          Description
          <input v-model="description" type="text" maxlength="240" placeholder="Short description of what belongs here." class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm" />
        </label>
        <label class="block text-sm font-medium text-content">
          Icon
          <select v-model="icon" class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none sm:text-sm">
            <option v-for="opt in ICON_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block text-sm font-medium text-content">
            Badge color
            <select v-model="colorToken" class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none sm:text-sm">
              <option v-for="opt in COLOR_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
          </label>
          <label class="block text-sm font-medium text-content">
            Sort order
            <input v-model.number="sortOrder" type="number" step="1" class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none sm:text-sm" />
          </label>
        </div>
      </div>

      <div>
        <button type="submit" :disabled="isSaving" class="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60">
          <Plus v-if="editingId === null" class="h-4 w-4" />
          {{ isSaving ? 'Saving...' : (editingId !== null ? 'Save category' : 'Add category') }}
        </button>
      </div>
    </form>

    <div class="space-y-3">
      <p v-if="isLoading" class="text-sm text-content-muted">Loading categories...</p>
      <div v-for="cat in categories" :key="cat.id" class="rounded-3xl border border-theme-border bg-surface p-5 shadow-xs" :class="{ 'opacity-60': cat.isArchived }">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="flex min-w-0 items-start gap-3">
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <component :is="categoryIcon(cat.icon)" class="h-5 w-5" />
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="font-semibold text-content">{{ cat.name }}</h4>
                <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="categoryBadgeClass(cat.colorToken)">{{ cat.slug }}</span>
                <span v-if="cat.isArchived" class="rounded-full bg-app-bg px-2 py-0.5 text-xs text-content-muted">Archived</span>
              </div>
              <p v-if="cat.description" class="mt-1 text-sm text-content-muted">{{ cat.description }}</p>
              <p class="mt-1 text-xs text-content-muted">Order: {{ cat.sortOrder }} · {{ cat.topicCount }} {{ cat.topicCount === 1 ? 'topic' : 'topics' }}</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="inline-flex items-center gap-1 rounded-full border border-theme-border px-3 py-1.5 text-sm font-medium hover:bg-app-bg" @click="startEdit(cat)">
              <Pencil class="h-3.5 w-3.5" /> Edit
            </button>
            <button type="button" class="inline-flex items-center gap-1 rounded-full border border-theme-border px-3 py-1.5 text-sm font-medium hover:bg-app-bg" @click="toggleArchive(cat)">
              <component :is="cat.isArchived ? RotateCcw : Archive" class="h-3.5 w-3.5" />
              {{ cat.isArchived ? 'Restore' : 'Archive' }}
            </button>
            <button
              v-if="cat.topicCount === 0"
              type="button"
              class="rounded-full p-2 text-danger hover:bg-danger-subtle"
              aria-label="Delete category"
              @click="deleteCategory(cat)"
            >
              <Trash2 class="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
