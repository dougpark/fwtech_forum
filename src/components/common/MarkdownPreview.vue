<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { useRouter } from 'vue-router';
import { sanitizeHtml } from '../../lib/sanitize';
import { createMarkdownRenderer } from '../../lib/markdown';
import ImageLightbox, { type LightboxImage } from './ImageLightbox.vue';
import 'github-markdown-css/github-markdown.css';

// Lazy-loaded so pdfjs-dist is never downloaded until a member clicks a PDF.
const PdfPreviewModal = defineAsyncComponent(() => import('./PdfPreviewModal.vue'));

const props = defineProps<{ source: string }>();

// html: true is required for underline (<u>) support, so the output is sanitized with DOMPurify
// (strips <script>, on* handlers, javascript: URLs) before it reaches v-html.
const md = createMarkdownRenderer();

const rendered = computed(() => sanitizeHtml(md.render(props.source ?? '')));
const router = useRouter();
const articleRef = ref<HTMLElement | null>(null);

const lightboxOpen = ref(false);
const lightboxImages = ref<LightboxImage[]>([]);
const lightboxIndex = ref(0);

const pdfOpen = ref(false);
const pdfUrl = ref('');
const pdfTitle = ref('');

// Same-origin links to app routes use the router instead of a full page load;
// clicking an image opens the gallery lightbox; clicking a PDF opens the lazy PDF preview.
function onContentClick(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const target = event.target as HTMLElement;
    const img = target.closest('img');
    const anchor = target.closest('a');

    if (img && !anchor && articleRef.value) {
        const imgs = Array.from(articleRef.value.querySelectorAll('img')).filter((el) => Boolean(el.getAttribute('src')));
        const index = imgs.indexOf(img);
        if (index >= 0) {
            event.preventDefault();
            lightboxImages.value = imgs.map((el) => ({
                src: el.currentSrc || el.src,
                alt: el.alt || undefined,
            }));
            lightboxIndex.value = index;
            lightboxOpen.value = true;
            return;
        }
    }

    if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return;

    if (url.pathname.startsWith('/api/media/') && url.pathname.toLowerCase().endsWith('.pdf') && url.searchParams.get('download') !== '1') {
        event.preventDefault();
        pdfUrl.value = `${url.pathname}${url.search}`;
        pdfTitle.value = anchor.textContent?.trim() || 'Document.pdf';
        pdfOpen.value = true;
        return;
    }

    const location = `${url.pathname}${url.search}${url.hash}`;
    if (!router.resolve(location).matched.length) return;
    event.preventDefault();
    void router.push(location);
}
</script>

<template>
  <article ref="articleRef" class="markdown-body" v-html="rendered" @click="onContentClick" />
  <ImageLightbox :open="lightboxOpen" :images="lightboxImages" :initial-index="lightboxIndex" @close="lightboxOpen = false" />
  <PdfPreviewModal v-if="pdfOpen" :open="pdfOpen" :url="pdfUrl" :title="pdfTitle" @close="pdfOpen = false" />
</template>

<style scoped>
.markdown-body {
    background: transparent;
    color: var(--theme-text);
    --fgColor-default: var(--theme-text);
    --fgColor-muted: var(--theme-text-muted);
    --fgColor-accent: var(--theme-accent);
    --bgColor-default: transparent;
    --borderColor-default: var(--theme-border);
    font-family: inherit;
    font-size: 1rem;
    box-sizing: border-box;
    min-width: 0;
}

.markdown-body :deep(img) {
    display: block;
    max-width: 100%;
    height: auto;
    margin-left: auto;
    margin-right: auto;
    border-radius: 0.75rem;
    cursor: zoom-in;
}

.markdown-body :deep(.task-list-item) {
    list-style-type: none;
}

.markdown-body :deep(.task-list-item-checkbox) {
    margin: 0 0.5rem 0.2rem -1.4rem;
    vertical-align: middle;
}
</style>
