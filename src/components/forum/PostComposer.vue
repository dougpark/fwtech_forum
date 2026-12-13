<script setup lang="ts">
import { computed, ref } from 'vue';
import { AtSign, Bold, Eye, FileText, ImagePlus, Italic, Link2, List, Pencil, X } from 'lucide-vue-next';
import MarkdownPreview from '../common/MarkdownPreview.vue';
import { formatMentionsForMarkdown } from '../../lib/mentions';
import { convertPastedLinkToMarkdown } from '../../lib/paste-link';

interface MentionCandidate {
  id: number;
  displayName: string;
}

const props = withDefaults(defineProps<{
  modelValue: string;
  imageKey?: string | null;
  placeholder?: string;
  rows?: number;
  allowImage?: boolean;
  allowPdf?: boolean;
}>(), {
  imageKey: null,
  placeholder: 'Write your message here...',
  rows: 5,
  allowImage: true,
  allowPdf: false,
});

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'update:imageKey': [value: string | null];
}>();

const textareaRef = ref<HTMLTextAreaElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const pdfInputRef = ref<HTMLInputElement | null>(null);
const isUploading = ref(false);
const isUploadingPdf = ref(false);
const uploadError = ref('');
const isPreview = ref(false);

const previewSource = computed(() => formatMentionsForMarkdown(props.modelValue));

// @mention autocomplete state
const mentionOpen = ref(false);
const mentionStart = ref(-1);
const mentionCandidates = ref<MentionCandidate[]>([]);
let mentionTimer: ReturnType<typeof setTimeout> | undefined;

function handleInput(event: Event) {
  const el = event.target as HTMLTextAreaElement;
  const value = el.value;
  emit('update:modelValue', value);

  const cursor = el.selectionStart;
  const beforeCursor = value.slice(0, cursor);
  const match = beforeCursor.match(/(?:^|\s)@([a-zA-Z0-9 .'-]{0,30})$/);
  if (!match) {
    mentionOpen.value = false;
    mentionStart.value = -1;
    return;
  }

  const query = match[1] ?? '';
  mentionStart.value = cursor - query.length - 1;
  clearTimeout(mentionTimer);
  mentionTimer = setTimeout(async () => {
    try {
      const response = await fetch(`/api/forum/members/search?q=${encodeURIComponent(query.trim())}`);
      if (!response.ok) return;
      mentionCandidates.value = await response.json() as MentionCandidate[];
      mentionOpen.value = mentionCandidates.value.length > 0;
    } catch {
      mentionOpen.value = false;
    }
  }, 150);
}

function insertMention(member: MentionCandidate) {
  const el = textareaRef.value;
  if (!el || mentionStart.value < 0) return;
  const cursor = el.selectionStart;
  const token = `@[${member.displayName}](user:${member.id}) `;
  const next = `${props.modelValue.slice(0, mentionStart.value)}${token}${props.modelValue.slice(cursor)}`;
  emit('update:modelValue', next);
  mentionOpen.value = false;
  mentionStart.value = -1;
  requestAnimationFrame(() => {
    const nextPos = mentionStart.value >= 0 ? mentionStart.value + token.length : next.length;
    el.focus();
    el.setSelectionRange(nextPos, nextPos);
  });
}

function triggerMention() {
  const el = textareaRef.value;
  if (!el) return;
  const start = el.selectionStart;
  const prefix = start > 0 && !/\s/.test(props.modelValue[start - 1]!) ? ' @' : '@';
  const next = `${props.modelValue.slice(0, start)}${prefix}${props.modelValue.slice(el.selectionEnd)}`;
  emit('update:modelValue', next);
  requestAnimationFrame(async () => {
    const pos = start + prefix.length;
    el.focus();
    el.setSelectionRange(pos, pos);
    mentionStart.value = pos - 1;
    const response = await fetch('/api/forum/members/search?q=');
    if (response.ok) {
      mentionCandidates.value = await response.json() as MentionCandidate[];
      mentionOpen.value = mentionCandidates.value.length > 0;
    }
  });
}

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

function extractClipboardImage(clipboard: DataTransfer): File | null {
  for (const file of Array.from(clipboard.files)) {
    if (file.type.startsWith('image/')) return file;
  }
  for (const item of Array.from(clipboard.items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}

function insertAtCursor(snippet: string) {
  const el = textareaRef.value;
  const current = props.modelValue;
  const start = el ? el.selectionStart : current.length;
  const end = el ? el.selectionEnd : current.length;
  const needsLeadingBreak = start > 0 && current[start - 1] !== '\n';
  const needsTrailingBreak = end < current.length && current[end] !== '\n';
  const inserted = `${needsLeadingBreak ? '\n' : ''}${snippet}${needsTrailingBreak ? '\n' : '\n'}`;
  const next = `${current.slice(0, start)}${inserted}${current.slice(end)}`;
  emit('update:modelValue', next);
  if (el) {
    requestAnimationFrame(() => {
      const pos = start + inserted.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }
}

async function uploadAndInsertImage(file: File) {
  isUploading.value = true;
  uploadError.value = '';
  try {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch('/api/media/upload', { method: 'POST', body: formData });
    const data = await response.json() as { error?: string; key?: string; url?: string };
    if (!response.ok || !data.key) throw new Error(data.error ?? 'Unable to upload image.');
    const url = data.url || `/api/media/${data.key}`;
    const rawAlt = file.name ? file.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '').trim() : '';
    const alt = rawAlt && rawAlt.toLowerCase() !== 'image' ? rawAlt : 'Photo';
    insertAtCursor(`![${alt}](${url})`);
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : 'Unable to upload image.';
  } finally {
    isUploading.value = false;
  }
}

function handlePaste(event: ClipboardEvent) {
  const el = textareaRef.value;
  const clipboard = event.clipboardData;
  if (!el || !clipboard) return;

  if (props.allowImage) {
    const imageFile = extractClipboardImage(clipboard);
    if (imageFile) {
      event.preventDefault();
      void uploadAndInsertImage(imageFile);
      return;
    }
  }

  const start = el.selectionStart;
  const end = el.selectionEnd;
  const converted = convertPastedLinkToMarkdown({
    plainText: clipboard.getData('text/plain'),
    html: clipboard.getData('text/html'),
    selectedText: props.modelValue.slice(start, end),
    textBeforeCursor: props.modelValue.slice(0, start),
  });
  if (!converted) return;

  event.preventDefault();
  const next = `${props.modelValue.slice(0, start)}${converted}${props.modelValue.slice(end)}`;
  emit('update:modelValue', next);
  requestAnimationFrame(() => {
    const pos = start + converted.length;
    el.focus();
    el.setSelectionRange(pos, pos);
  });
}

async function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  for (const file of files) {
    await uploadAndInsertImage(file);
  }
}

async function handlePdfSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  isUploadingPdf.value = true;
  uploadError.value = '';
  try {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch('/api/media/upload-pdf', { method: 'POST', body: formData });
    const data = await response.json() as { error?: string; url?: string; filename?: string };
    if (!response.ok || !data.url) throw new Error(data.error ?? 'Unable to upload PDF.');
    const label = (data.filename || file.name || 'Lecture Notes.pdf').replace(/[[\]]/g, '');
    insertAtCursor(`\n::: document\n[${label}](${data.url})\n:::\n`);
  } catch (err) {
    uploadError.value = err instanceof Error ? err.message : 'Unable to upload PDF.';
  } finally {
    isUploadingPdf.value = false;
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
      <button type="button" class="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-content-muted hover:bg-surface hover:text-content" title="Mention a member" @click="triggerMention">
        <AtSign class="h-3.5 w-3.5" />
        <span class="hidden sm:inline">Mention</span>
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
        <input ref="fileInputRef" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" class="hidden" @change="handleFileSelect" />
      </template>

      <template v-if="allowPdf">
        <button
          type="button"
          :disabled="isUploadingPdf"
          class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-accent hover:bg-surface disabled:opacity-60"
          @click="pdfInputRef?.click()"
        >
          <FileText class="h-3.5 w-3.5" />
          {{ isUploadingPdf ? 'Uploading PDF...' : 'Add PDF' }}
        </button>
        <input ref="pdfInputRef" type="file" accept="application/pdf,.pdf" class="hidden" @change="handlePdfSelect" />
      </template>

      <button
        type="button"
        class="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors"
        :class="isPreview ? 'bg-accent text-on-accent' : 'text-content-muted hover:bg-surface hover:text-content'"
        @click="isPreview = !isPreview"
      >
        <component :is="isPreview ? Pencil : Eye" class="h-3.5 w-3.5" />
        {{ isPreview ? 'Edit' : 'Preview' }}
      </button>
    </div>

    <div v-if="isPreview" class="-mt-2 min-h-32 rounded-b-xl border border-theme-border bg-surface px-4 py-3">
      <MarkdownPreview v-if="modelValue.trim()" :source="previewSource" />
      <p v-else class="text-sm text-content-muted">Nothing to preview yet.</p>
    </div>

    <div v-else class="relative -mt-2">
      <textarea
        ref="textareaRef"
        :value="modelValue"
        :rows="rows"
        :placeholder="placeholder"
        class="w-full rounded-b-xl border border-theme-border bg-surface px-4 py-3 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
        @input="handleInput"
        @paste="handlePaste"
        @keydown.escape="mentionOpen = false"
      />

      <div
        v-if="mentionOpen && mentionCandidates.length"
        class="absolute left-0 right-0 z-20 mt-1 max-h-52 overflow-y-auto rounded-xl border border-theme-border bg-surface p-1 shadow-lg"
        role="listbox"
        aria-label="Mention a member"
      >
        <button
          v-for="member in mentionCandidates"
          :key="member.id"
          type="button"
          role="option"
          class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
          @mousedown.prevent="insertMention(member)"
        >
          <AtSign class="h-3.5 w-3.5 text-accent" />
          <span class="font-medium">{{ member.displayName }}</span>
        </button>
      </div>
    </div>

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
