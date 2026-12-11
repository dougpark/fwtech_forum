<script setup lang="ts">
import { ref } from 'vue';
import { Bold, ImagePlus, Italic, Link2, List, X } from 'lucide-vue-next';

const props = withDefaults(defineProps<{
  modelValue: string;
  imageKey?: string | null;
  placeholder?: string;
  rows?: number;
  allowImage?: boolean;
}>(), {
  imageKey: null,
  placeholder: 'Write your message here...',
  rows: 5,
  allowImage: true,
});

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'update:imageKey': [value: string | null];
}>();

const textareaRef = ref<HTMLTextAreaElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const isUploading = ref(false);
const uploadError = ref('');

function wrapSelection(prefix: string, suffix = '', fallback = 'text') {
  const el = textareaRef.value;
  if (!el) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const current = props.modelValue;
  const selected = current.slice(start, end) || fallback;
  const next = `${current.slice(0, start)}${prefix}${selected}${suffix}${current.slice(end)}`;
  emit('update:modelValue', next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
  });
}

function insertLink() {
  wrapSelection('[', '](https://example.com)', 'link text');
}

function insertList() {
  const el = textareaRef.value;
  if (!el) return;
  const start = el.selectionStart;
  const prefix = start > 0 && props.modelValue[start - 1] !== '\n' ? '\n- ' : '- ';
  wrapSelection(prefix, '', 'list item');
}

async function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  isUploading.value = true;
  uploadError.value = '';
  try {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch('/api/media/upload', { method: 'POST', body: formData });
    const data = await response.json() as { error?: string; key?: string };
    if (!response.ok || !data.key) throw new Error(data.error ?? 'Unable to upload image.');
    emit('update:imageKey', data.key);
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : 'Unable to upload image.';
  } finally {
    isUploading.value = false;
  }
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center gap-1 rounded-t-xl border border-b-0 border-theme-border bg-app-bg/60 px-2 py-1.5">
      <button type="button" class="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-content-muted hover:bg-surface hover:text-content" title="Bold" @click="wrapSelection('**', '**', 'bold text')">
        <Bold class="h-3.5 w-3.5" />
        <span class="hidden sm:inline">Bold</span>
      </button>
      <button type="button" class="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-content-muted hover:bg-surface hover:text-content" title="Italic" @click="wrapSelection('*', '*', 'italic text')">
        <Italic class="h-3.5 w-3.5" />
        <span class="hidden sm:inline">Italic</span>
      </button>
      <button type="button" class="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-content-muted hover:bg-surface hover:text-content" title="Bullet list" @click="insertList">
        <List class="h-3.5 w-3.5" />
        <span class="hidden sm:inline">List</span>
      </button>
      <button type="button" class="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-content-muted hover:bg-surface hover:text-content" title="Insert link" @click="insertLink">
        <Link2 class="h-3.5 w-3.5" />
        <span class="hidden sm:inline">Link</span>
      </button>
      <template v-if="allowImage">
        <span class="mx-1 h-4 w-px bg-theme-border" aria-hidden="true" />
        <button
          type="button"
          :disabled="isUploading"
          class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-accent hover:bg-surface disabled:opacity-60"
          @click="fileInputRef?.click()"
        >
          <ImagePlus class="h-3.5 w-3.5" />
          {{ isUploading ? 'Uploading...' : 'Add photo' }}
        </button>
        <input ref="fileInputRef" type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="hidden" @change="handleFileSelect" />
      </template>
    </div>

    <textarea
      ref="textareaRef"
      :value="modelValue"
      :rows="rows"
      :placeholder="placeholder"
      class="-mt-2 w-full rounded-b-xl border border-theme-border bg-surface px-4 py-3 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />

    <p v-if="uploadError" class="rounded-xl bg-danger-subtle p-2.5 text-xs text-danger">{{ uploadError }}</p>

    <div v-if="imageKey" class="relative inline-block rounded-xl border border-theme-border bg-app-bg p-2">
      <img :src="`/api/media/${imageKey}`" alt="Attached photo preview" class="max-h-40 rounded-lg object-contain" />
      <button
        type="button"
        class="absolute -right-2 -top-2 rounded-full border border-theme-border bg-surface p-1 text-content-muted shadow-sm hover:text-danger"
        aria-label="Remove attached photo"
        @click="emit('update:imageKey', null)"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>
  </div>
</template>
