<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, Calendar, MessageCircle, MessageSquare, ThumbsUp, UserRound } from 'lucide-vue-next';
import { categoryBadgeClass, formatRelativeTime } from '../components/forum/categoryIcons';

interface MemberProfileResponse {
  member: {
    id: number;
    displayName: string;
    bio: string | null;
    createdAt: string | null;
    topicCount: number;
    replyCount: number;
  };
  recentTopics: Array<{
    id: number;
    title: string;
    categoryName: string;
    categoryColor: string;
    replyCount: number;
    likeCount: number;
    createdAt: string | null;
  }>;
  recentReplies: Array<{
    id: number;
    topicId: number;
    topicTitle: string;
    excerpt: string;
    createdAt: string | null;
  }>;
}

const route = useRoute();
const profile = ref<MemberProfileResponse | null>(null);
const isLoading = ref(true);
const error = ref('');

async function loadProfile() {
  isLoading.value = true;
  error.value = '';
  try {
    const response = await fetch(`/api/forum/members/${route.params.id}`);
    const data = await response.json() as MemberProfileResponse & { error?: string };
    if (!response.ok || !data.member) throw new Error(data.error ?? 'Member not found.');
    profile.value = data;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to load member profile.';
  } finally {
    isLoading.value = false;
  }
}

function formatJoined(value: string | null): string {
  if (!value) return '';
  return new Date(value).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

watch(() => route.params.id, loadProfile);
onMounted(loadProfile);
</script>

<template>
  <section class="mx-auto max-w-3xl space-y-6">
    <div>
      <RouterLink to="/forum" class="inline-flex items-center gap-1.5 text-sm font-medium text-content-muted hover:text-accent">
        <ArrowLeft class="h-4 w-4" />
        Back to Forum
      </RouterLink>
    </div>

    <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
    <p v-else-if="isLoading" class="rounded-2xl border border-theme-border bg-surface p-8 text-center text-content-muted">
      Loading profile...
    </p>

    <template v-else-if="profile">
      <div class="rounded-3xl border border-theme-border bg-surface p-6 shadow-xs sm:p-8">
        <div class="flex flex-wrap items-start gap-4">
          <div class="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <UserRound class="h-8 w-8" />
          </div>
          <div class="min-w-0 flex-1 space-y-2">
            <h1 class="text-2xl font-semibold tracking-tight text-content">{{ profile.member.displayName }}</h1>
            <p v-if="profile.member.bio" class="text-base text-content-muted">{{ profile.member.bio }}</p>
            <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-content-muted">
              <span v-if="profile.member.createdAt" class="inline-flex items-center gap-1.5">
                <Calendar class="h-4 w-4" />
                Joined {{ formatJoined(profile.member.createdAt) }}
              </span>
              <span class="inline-flex items-center gap-1.5">
                <MessageSquare class="h-4 w-4" />
                {{ profile.member.topicCount }} {{ profile.member.topicCount === 1 ? 'topic' : 'topics' }}
              </span>
              <span class="inline-flex items-center gap-1.5">
                <MessageCircle class="h-4 w-4" />
                {{ profile.member.replyCount }} {{ profile.member.replyCount === 1 ? 'reply' : 'replies' }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div class="space-y-3">
        <h2 class="text-lg font-semibold text-content">Discussions Started</h2>
        <p v-if="!profile.recentTopics.length" class="rounded-2xl border border-theme-border bg-surface p-5 text-sm text-content-muted">
          No discussions started yet.
        </p>
        <div v-else class="space-y-2.5">
          <RouterLink
            v-for="topic in profile.recentTopics"
            :key="topic.id"
            :to="`/forum/topics/${topic.id}`"
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-theme-border bg-surface p-4 hover:border-accent/40"
          >
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium text-content">{{ topic.title }}</span>
                <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="categoryBadgeClass(topic.categoryColor)">
                  {{ topic.categoryName }}
                </span>
              </div>
              <p class="mt-1 text-xs text-content-muted">{{ formatRelativeTime(topic.createdAt) }}</p>
            </div>
            <div class="flex items-center gap-3 text-xs text-content-muted">
              <span class="inline-flex items-center gap-1"><ThumbsUp class="h-3.5 w-3.5" /> {{ topic.likeCount }}</span>
              <span class="inline-flex items-center gap-1"><MessageCircle class="h-3.5 w-3.5" /> {{ topic.replyCount }}</span>
            </div>
          </RouterLink>
        </div>
      </div>

      <div class="space-y-3">
        <h2 class="text-lg font-semibold text-content">Recent Replies</h2>
        <p v-if="!profile.recentReplies.length" class="rounded-2xl border border-theme-border bg-surface p-5 text-sm text-content-muted">
          No replies yet.
        </p>
        <div v-else class="space-y-2.5">
          <RouterLink
            v-for="reply in profile.recentReplies"
            :key="reply.id"
            :to="`/forum/topics/${reply.topicId}`"
            class="block rounded-xl border border-theme-border bg-surface p-4 hover:border-accent/40"
          >
            <p class="text-sm font-medium text-content">Re: {{ reply.topicTitle }}</p>
            <p v-if="reply.excerpt" class="mt-1 text-sm text-content-muted">{{ reply.excerpt }}</p>
            <p class="mt-1 text-xs text-content-muted">{{ formatRelativeTime(reply.createdAt) }}</p>
          </RouterLink>
        </div>
      </div>
    </template>
  </section>
</template>
