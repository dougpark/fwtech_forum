<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, Download, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-vue-next';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const props = defineProps<{
  open: boolean;
  url: string;
  title?: string;
}>();

const emit = defineEmits<{
  close: [];
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const pageNumber = ref(1);
const pageCount = ref(0);
const zoom = ref(1.15);
const isLoading = ref(false);
const error = ref('');

let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
let renderTask: pdfjsLib.RenderTask | null = null;
let cachedBlob: Blob | null = null;

const downloadUrl = computed(() => {
  if (!props.url) return '';
  const sep = props.url.includes('?') ? '&' : '?';
  return `${props.url}${sep}download=1`;
});

const safeFilename = computed(() => {
  const raw = (props.title || 'document.pdf').trim();
  return raw.toLowerCase().endsWith('.pdf') ? raw : `${raw}.pdf`;
});

function isIosOrIpadOs(): boolean {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

async function handleDownload() {
  // On iOS/iPadOS (especially standalone PWAs), <a download> replaces the PWA WebView with a
  // dead-end PDF viewer. Using the Web Share API with the already-loaded File opens the native
  // iOS Share Sheet ("Save to Files", Print, Books, etc.) without leaving the app.
  if (cachedBlob && isIosOrIpadOs() && typeof navigator.share === 'function') {
    const file = new File([cachedBlob], safeFilename.value, { type: 'application/pdf' });
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        // Omit `title` so iOS "Save to Files" doesn't create a second `text` file containing the filename.
        await navigator.share({ files: [file] });
        return;
      } catch (err: unknown) {
        // User cancelled the share sheet — stay in the preview cleanly.
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
  }

  if (cachedBlob) {
    const objectUrl = URL.createObjectURL(cachedBlob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = safeFilename.value;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return;
  }

  // Fallback if download is clicked before the preview finishes loading.
  window.open(downloadUrl.value, '_blank', 'noopener,noreferrer');
}

async function renderPage() {
  if (!pdfDoc || !canvasRef.value) return;
  if (renderTask) {
    renderTask.cancel();
    renderTask = null;
  }

  try {
    const page = await pdfDoc.getPage(pageNumber.value);
    const canvas = canvasRef.value;
    const context = canvas.getContext('2d');
    if (!context) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewport = page.getViewport({ scale: zoom.value * dpr });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
    canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

    renderTask = page.render({ canvas, canvasContext: context, viewport });
    await renderTask.promise;
    renderTask = null;
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'RenderingCancelledException') return;
    error.value = 'Unable to render this PDF page. You can still download the file using the button above.';
  }
}

async function loadDocument() {
  if (!props.url) return;
  isLoading.value = true;
  error.value = '';
  pageNumber.value = 1;
  pageCount.value = 0;

  if (pdfDoc) {
    await pdfDoc.destroy();
    pdfDoc = null;
  }

  cachedBlob = null;
  try {
    const response = await fetch(props.url);
    if (!response.ok) throw new Error('Unable to load PDF document.');
    const data = await response.arrayBuffer();
    // Copy into a Blob before pdf.js transfers/detaches the ArrayBuffer to its worker.
    cachedBlob = new Blob([data.slice(0)], { type: 'application/pdf' });
    const loadingTask = pdfjsLib.getDocument({ data });
    pdfDoc = await loadingTask.promise;
    pageCount.value = pdfDoc.numPages;
    await renderPage();
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to preview this PDF. Try downloading it instead.';
  } finally {
    isLoading.value = false;
  }
}

function prevPage() {
  if (pageNumber.value <= 1) return;
  pageNumber.value -= 1;
}

function nextPage() {
  if (pageNumber.value >= pageCount.value) return;
  pageNumber.value += 1;
}

function zoomIn() {
  zoom.value = Math.min(2.5, Math.round((zoom.value + 0.25) * 100) / 100);
}

function zoomOut() {
  zoom.value = Math.max(0.6, Math.round((zoom.value - 0.25) * 100) / 100);
}

function resetZoom() {
  zoom.value = 1.15;
}

function onKeyDown(event: KeyboardEvent) {
  if (!props.open) return;
  if (event.key === 'Escape') emit('close');
  else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    prevPage();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    nextPage();
  }
}

watch([pageNumber, zoom], () => {
  if (props.open && pdfDoc) void renderPage();
});

watch(
  () => [props.open, props.url] as const,
  ([isOpen]) => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      void loadDocument();
    } else {
      document.body.style.overflow = '';
    }
  },
  { immediate: true },
);

onMounted(() => window.addEventListener('keydown', onKeyDown));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  document.body.style.overflow = '';
  if (renderTask) renderTask.cancel();
  if (pdfDoc) void pdfDoc.destroy();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex flex-col bg-black/90 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="PDF preview"
      @click.self="emit('close')"
    >
      <!-- Top Bar -->
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-black/60 px-4 py-3 sm:px-6">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold text-white">{{ title || 'Document Preview' }}</p>
          <p v-if="pageCount > 0" class="text-xs text-white/70">Page {{ pageNumber }} of {{ pageCount }}</p>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <div v-if="pageCount > 1" class="mr-1 inline-flex items-center gap-1">
            <button
              type="button"
              class="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
              aria-label="Previous page"
              :disabled="pageNumber <= 1"
              @click="prevPage"
            >
              <ChevronLeft class="h-5 w-5" />
            </button>
            <button
              type="button"
              class="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
              aria-label="Next page"
              :disabled="pageNumber >= pageCount"
              @click="nextPage"
            >
              <ChevronRight class="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            class="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
            aria-label="Zoom out"
            :disabled="zoom <= 0.6"
            @click="zoomOut"
          >
            <ZoomOut class="h-4 w-4" />
          </button>
          <button
            type="button"
            class="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            aria-label="Reset zoom"
            @click="resetZoom"
          >
            <RotateCcw class="h-4 w-4" />
          </button>
          <button
            type="button"
            class="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
            aria-label="Zoom in"
            :disabled="zoom >= 2.5"
            @click="zoomIn"
          >
            <ZoomIn class="h-4 w-4" />
          </button>

          <button
            type="button"
            class="ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90"
            @click="handleDownload"
          >
            <Download class="h-4 w-4" />
            <span class="hidden sm:inline">Download</span>
          </button>

          <button
            type="button"
            class="ml-1 inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
            aria-label="Close PDF preview"
            @click="emit('close')"
          >
            <X class="h-5 w-5" />
          </button>
        </div>
      </div>

      <!-- Canvas Stage -->
      <div class="flex-1 overflow-auto p-4 sm:p-6" @click.self="emit('close')">
        <div class="mx-auto flex min-h-full w-fit flex-col items-center justify-center">
          <p v-if="isLoading" class="text-sm text-white/80">Loading PDF preview...</p>
          <div v-else-if="error" class="max-w-md rounded-2xl bg-white/10 p-6 text-center">
            <p class="text-sm text-white">{{ error }}</p>
            <button
              type="button"
              class="mt-4 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent"
              @click="handleDownload"
            >
              <Download class="h-4 w-4" />
              Download PDF
            </button>
          </div>
          <canvas v-show="!isLoading && !error" ref="canvasRef" class="rounded-lg bg-white shadow-2xl" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
