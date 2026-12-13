<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-vue-next';

export interface LightboxImage {
  src: string;
  alt?: string;
}

const props = defineProps<{
  open: boolean;
  images: LightboxImage[];
  initialIndex?: number;
}>();

const emit = defineEmits<{
  close: [];
}>();

const currentIndex = ref(0);
const scale = ref(1);
const panX = ref(0);
const panY = ref(0);

// Swipe & animation state
const dragOffsetX = ref(0);
const isDragging = ref(false);
const trackAnimated = ref(false);

// Touch tracking
let touchStartX = 0;
let touchStartY = 0;
let panStartX = 0;
let panStartY = 0;
let pinchStartDist = 0;
let pinchStartScale = 1;
let lastTapTime = 0;

const MIN_SCALE = 1;
const MAX_SCALE = 4;

const currentImage = computed(() => props.images[currentIndex.value] ?? null);
const hasMultiple = computed(() => props.images.length > 1);
const canPrev = computed(() => hasMultiple.value && currentIndex.value > 0);
const canNext = computed(() => hasMultiple.value && currentIndex.value < props.images.length - 1);

const trackStyle = computed(() => ({
  transform: `translate3d(calc(${-currentIndex.value * 100}% + ${dragOffsetX.value}px), 0, 0)`,
  transition: isDragging.value || !trackAnimated.value
    ? 'none'
    : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
}));

function activeImageStyle(index: number) {
  if (index !== currentIndex.value) return undefined;
  return {
    transform: `translate3d(${panX.value}px, ${panY.value}px, 0) scale(${scale.value})`,
    transition: isDragging.value ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
  };
}

function resetTransform() {
  scale.value = 1;
  panX.value = 0;
  panY.value = 0;
  dragOffsetX.value = 0;
  isDragging.value = false;
}

function goPrev() {
  if (!canPrev.value) return;
  trackAnimated.value = true;
  resetTransform();
  currentIndex.value -= 1;
}

function goNext() {
  if (!canNext.value) return;
  trackAnimated.value = true;
  resetTransform();
  currentIndex.value += 1;
}

function setScale(next: number) {
  const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
  scale.value = Math.round(clamped * 100) / 100;
  if (scale.value <= 1) {
    panX.value = 0;
    panY.value = 0;
  }
}

function zoomIn() {
  setScale(scale.value + 0.5);
}

function zoomOut() {
  setScale(scale.value - 0.5);
}

function touchDistance(t1: Touch, t2: Touch): number {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function clampPan(x: number, y: number) {
  const maxX = (window.innerWidth * (scale.value - 1)) / 2 + 80;
  const maxY = (window.innerHeight * (scale.value - 1)) / 2 + 80;
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

function onTouchStart(event: TouchEvent) {
  if (event.touches.length === 2) {
    isDragging.value = true;
    pinchStartDist = touchDistance(event.touches[0]!, event.touches[1]!);
    pinchStartScale = scale.value;
    dragOffsetX.value = 0;
    return;
  }
  if (event.touches.length === 1) {
    const touch = event.touches[0]!;
    const now = Date.now();
    if (now - lastTapTime < 280) {
      // Double-tap toggles 1x <-> 2x zoom
      if (scale.value > 1) resetTransform();
      else setScale(2);
      lastTapTime = 0;
      return;
    }
    lastTapTime = now;

    isDragging.value = true;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    panStartX = panX.value;
    panStartY = panY.value;
    dragOffsetX.value = 0;
  }
}

function onTouchMove(event: TouchEvent) {
  if (event.touches.length === 2 && pinchStartDist > 0) {
    const dist = touchDistance(event.touches[0]!, event.touches[1]!);
    setScale(pinchStartScale * (dist / pinchStartDist));
    const clamped = clampPan(panX.value, panY.value);
    panX.value = clamped.x;
    panY.value = clamped.y;
    return;
  }

  if (event.touches.length === 1 && isDragging.value) {
    const touch = event.touches[0]!;
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;

    if (scale.value > 1) {
      const clamped = clampPan(panStartX + dx, panStartY + dy);
      panX.value = clamped.x;
      panY.value = clamped.y;
    } else if (hasMultiple.value) {
      // Apply gentle resistance at first/last image boundaries
      const atEdge = (dx > 0 && !canPrev.value) || (dx < 0 && !canNext.value);
      dragOffsetX.value = atEdge ? dx * 0.25 : dx;
    }
  }
}

function onTouchEnd(event: TouchEvent) {
  if (event.touches.length < 2) {
    pinchStartDist = 0;
  }
  if (event.touches.length === 0) {
    const finalOffset = dragOffsetX.value;
    isDragging.value = false;
    if (scale.value <= 1 && Math.abs(finalOffset) > 60) {
      if (finalOffset < 0 && canNext.value) {
        goNext();
        return;
      }
      if (finalOffset > 0 && canPrev.value) {
        goPrev();
        return;
      }
    }
    dragOffsetX.value = 0;
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (!props.open) return;
  if (event.key === 'Escape') emit('close');
  else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    goPrev();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    goNext();
  } else if (event.key === '+' || event.key === '=') {
    event.preventDefault();
    zoomIn();
  } else if (event.key === '-') {
    event.preventDefault();
    zoomOut();
  } else if (event.key === '0') {
    event.preventDefault();
    resetTransform();
  }
}

watch(
  () => [props.open, props.initialIndex] as const,
  ([isOpen, idx]) => {
    if (isOpen) {
      // Snap immediately to the clicked image without animating from index 0
      trackAnimated.value = false;
      currentIndex.value = Math.min(Math.max(0, idx ?? 0), Math.max(0, props.images.length - 1));
      resetTransform();
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => {
        trackAnimated.value = true;
      });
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
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && currentImage"
      class="fixed inset-0 z-50 flex flex-col bg-black/92 text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      @click.self="emit('close')"
    >
      <!-- Top Controls -->
      <div class="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <span class="text-sm font-medium text-white/80">
          <template v-if="hasMultiple">{{ currentIndex + 1 }} / {{ images.length }}</template>
        </span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
            aria-label="Zoom out"
            title="Zoom out"
            :disabled="scale <= MIN_SCALE"
            @click="zoomOut"
          >
            <ZoomOut class="h-5 w-5" />
          </button>
          <button
            type="button"
            class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
            aria-label="Reset zoom"
            title="Reset zoom"
            :disabled="scale === 1"
            @click="resetTransform"
          >
            <RotateCcw class="h-4 w-4" />
          </button>
          <button
            type="button"
            class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
            aria-label="Zoom in"
            title="Zoom in"
            :disabled="scale >= MAX_SCALE"
            @click="zoomIn"
          >
            <ZoomIn class="h-5 w-5" />
          </button>
          <button
            type="button"
            class="ml-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
            aria-label="Close image viewer"
            title="Close (Esc)"
            @click="emit('close')"
          >
            <X class="h-5 w-5" />
          </button>
        </div>
      </div>

      <!-- Stage -->
      <div
        class="relative flex flex-1 items-center overflow-hidden pb-6"
        style="touch-action: none"
        @touchstart.passive="onTouchStart"
        @touchmove.prevent="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchEnd"
      >
        <button
          v-if="canPrev"
          type="button"
          class="absolute left-3 z-10 inline-flex min-h-12 min-w-12 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs transition-colors hover:bg-black/75 sm:left-5"
          aria-label="Previous image"
          title="Previous (Left Arrow)"
          @click.stop="goPrev"
        >
          <ChevronLeft class="h-6 w-6" />
        </button>

        <div class="flex h-full w-full will-change-transform" :style="trackStyle">
          <div
            v-for="(img, idx) in images"
            :key="`${idx}-${img.src}`"
            class="flex h-full w-full shrink-0 items-center justify-center px-4"
            @click.self="emit('close')"
          >
            <img
              :src="img.src"
              :alt="img.alt || 'Photo'"
              class="max-h-[82dvh] max-w-[92vw] rounded-lg object-contain shadow-2xl will-change-transform"
              :style="activeImageStyle(idx)"
              draggable="false"
              @dblclick="idx === currentIndex && (scale > 1 ? resetTransform() : setScale(2))"
            />
          </div>
        </div>

        <button
          v-if="canNext"
          type="button"
          class="absolute right-3 z-10 inline-flex min-h-12 min-w-12 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs transition-colors hover:bg-black/75 sm:right-5"
          aria-label="Next image"
          title="Next (Right Arrow)"
          @click.stop="goNext"
        >
          <ChevronRight class="h-6 w-6" />
        </button>
      </div>

      <!-- Caption -->
      <div v-if="currentImage.alt && currentImage.alt !== 'Photo'" class="px-6 pb-4 text-center text-sm text-white/80">
        {{ currentImage.alt }}
      </div>
    </div>
  </Teleport>
</template>
