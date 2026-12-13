<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Bookmark, Check, Copy, Palette, Plus, Save, Trash2 } from 'lucide-vue-next';
import { useSiteSettings } from '../composables/useSiteSettings';
import { useTheme } from '../composables/useTheme';

const { siteName } = useSiteSettings();
const { theme, themeOptions, applyTheme } = useTheme();
const copiedBookmarklet = ref(false);

const bookmarkletHref = computed(() => {
  const origin = window.location.origin;
  return `javascript:(()=>{const u=location.href,t=document.title,q=(window.getSelection?String(window.getSelection()):'').trim().slice(0,1500);window.open('${origin}/forum?new=1&title='+encodeURIComponent(t)+'&url='+encodeURIComponent(u)+(q?'&quote='+encodeURIComponent(q):''),'_blank');})();`;
});

async function copyBookmarklet() {
  try {
    await navigator.clipboard.writeText(bookmarkletHref.value);
    copiedBookmarklet.value = true;
    setTimeout(() => { copiedBookmarklet.value = false; }, 3000);
  } catch {
    // Ignore clipboard restrictions
  }
}

const email = ref('');
const fullName = ref('');
const displayName = ref('');
const bio = ref('');
const emailOnReply = ref(true);
const emailOnMention = ref(true);
const loginEmails = ref<string[]>([]);

const isLoading = ref(true);
const isSaving = ref(false);
const error = ref('');
const saved = ref(false);

async function loadSettings() {
  isLoading.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/account/settings');
    const data = await response.json() as {
      error?: string;
      email?: string;
      fullName?: string | null;
      displayName?: string | null;
      bio?: string | null;
      emailOnReply?: boolean;
      emailOnMention?: boolean;
      loginEmails?: string[];
    };
    if (!response.ok) throw new Error(data.error ?? 'Unable to load your settings.');
    email.value = data.email ?? '';
    fullName.value = data.fullName ?? '';
    displayName.value = data.displayName ?? data.fullName ?? '';
    bio.value = data.bio ?? '';
    emailOnReply.value = Boolean(data.emailOnReply);
    emailOnMention.value = Boolean(data.emailOnMention);
    loginEmails.value = data.loginEmails ?? [];
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to load your settings.';
  } finally {
    isLoading.value = false;
  }
}

async function saveSettings() {
  isSaving.value = true;
  error.value = '';
  saved.value = false;
  try {
    const profileResp = await fetch('/api/account/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: fullName.value,
        displayName: displayName.value,
        bio: bio.value,
        emailOnReply: emailOnReply.value,
        emailOnMention: emailOnMention.value,
      }),
    });
    const profileData = await profileResp.json() as { error?: string; displayName?: string | null };
    if (!profileResp.ok) throw new Error(profileData.error ?? 'Unable to save profile.');
    if (profileData.displayName) displayName.value = profileData.displayName;

    const emailsResp = await fetch('/api/account/login-emails', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: loginEmails.value }),
    });
    const emailsData = await emailsResp.json() as { error?: string; emails?: string[] };
    if (!emailsResp.ok) throw new Error(emailsData.error ?? 'Unable to save sign-in emails.');
    loginEmails.value = emailsData.emails ?? [];
    saved.value = true;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unable to save settings.';
  } finally {
    isSaving.value = false;
  }
}

onMounted(loadSettings);
</script>

<template>
  <section class="mx-auto max-w-2xl space-y-6">
    <div>
      <h2 class="text-2xl font-semibold tracking-tight text-content">Account &amp; Forum Settings</h2>
      <p class="mt-1 text-sm text-content-muted">Manage your profile, notification preferences, sign-in emails, and color theme.</p>
    </div>

    <p v-if="isLoading" class="rounded-2xl border border-theme-border bg-surface p-8 text-center text-content-muted">
      Loading settings...
    </p>

    <form v-else class="space-y-6" @submit.prevent="saveSettings">
      <!-- Profile -->
      <div class="space-y-4 rounded-3xl border border-theme-border bg-surface p-6 shadow-xs">
        <h3 class="text-lg font-semibold text-content">Profile</h3>
        <p class="text-xs text-content-muted">Your email ({{ email }}) is private and never shown to other members.</p>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label class="block text-sm font-medium text-content">
            Full name
            <input
              v-model="fullName"
              type="text"
              required
              maxlength="100"
              class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
            />
          </label>
          <label class="block text-sm font-medium text-content">
            Display name
            <input
              v-model="displayName"
              type="text"
              maxlength="100"
              placeholder="Defaults to your full name"
              class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
            />
          </label>
        </div>

        <label class="block text-sm font-medium text-content">
          Short bio <span class="font-normal text-content-muted">(optional — shown on your member profile)</span>
          <textarea
            v-model="bio"
            rows="3"
            maxlength="400"
            placeholder="e.g. Retired engineer interested in home networking, photography, and practical AI."
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
          />
        </label>
      </div>

      <!-- Notification Preferences -->
      <div class="space-y-4 rounded-3xl border border-theme-border bg-surface p-6 shadow-xs">
        <h3 class="text-lg font-semibold text-content">Email Notifications</h3>
        <label class="flex items-start gap-3">
          <input v-model="emailOnReply" type="checkbox" class="mt-1 h-4 w-4 accent-accent" />
          <span>
            <span class="block text-sm font-medium text-content">Email me when someone replies to my discussion</span>
            <span class="block text-xs text-content-muted">You’ll still see replies in your notification bell even if email is turned off.</span>
          </span>
        </label>
        <label class="flex items-start gap-3">
          <input v-model="emailOnMention" type="checkbox" class="mt-1 h-4 w-4 accent-accent" />
          <span>
            <span class="block text-sm font-medium text-content">Email me when someone @mentions me</span>
            <span class="block text-xs text-content-muted">Sent when another member tags your name in a topic or reply.</span>
          </span>
        </label>
      </div>

      <!-- Sign-in Alias Emails -->
      <div class="space-y-3 rounded-3xl border border-theme-border bg-surface p-6 shadow-xs">
        <h3 class="text-lg font-semibold text-content">Sign-in Alias Emails</h3>
        <p class="text-xs text-content-muted">Add another email address you can also use to sign in. It stays private.</p>
        <div v-for="(_, index) in loginEmails" :key="index" class="flex items-center gap-2">
          <input
            v-model="loginEmails[index]"
            type="email"
            placeholder="alternate@example.com"
            class="min-w-0 flex-1 rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
          />
          <button
            type="button"
            class="rounded-full p-2 text-danger hover:bg-danger-subtle"
            aria-label="Remove alias email"
            @click="loginEmails.splice(index, 1)"
          >
            <Trash2 class="h-4 w-4" />
          </button>
        </div>
        <button type="button" class="inline-flex items-center gap-1 text-sm font-medium text-accent" @click="loginEmails.push('')">
          <Plus class="h-4 w-4" /> Add email
        </button>
      </div>

      <!-- Color Theme -->
      <div class="space-y-3 rounded-3xl border border-theme-border bg-surface p-6 shadow-xs">
        <div class="flex items-center gap-2">
          <Palette class="h-4 w-4 text-accent" />
          <h3 class="text-lg font-semibold text-content">Color Theme</h3>
        </div>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            v-for="option in themeOptions"
            :key="option.name"
            type="button"
            class="flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors"
            :class="theme === option.name ? 'border-accent bg-accent/10 font-medium text-content' : 'border-theme-border text-content-muted hover:bg-app-bg'"
            @click="applyTheme(option.name)"
          >
            <span class="flex shrink-0 overflow-hidden rounded-full border border-theme-border" aria-hidden="true">
              <span v-for="color in option.colors" :key="color" class="h-4 w-2.5" :style="{ backgroundColor: color }" />
            </span>
            <span class="flex-1">{{ option.label }}</span>
            <Check v-if="theme === option.name" class="h-4 w-4 text-accent" />
          </button>
        </div>
      </div>

      <!-- Browser Bookmarklet -->
      <div class="space-y-3 rounded-3xl border border-theme-border bg-surface p-6 shadow-xs">
        <div class="flex items-center gap-2">
          <Bookmark class="h-4 w-4 text-accent" />
          <h3 class="text-lg font-semibold text-content">Share Web Articles Bookmarklet</h3>
        </div>
        <p class="text-sm text-content-muted">
          Drag this button to your browser’s Bookmarks Bar. When reading an article online, highlight any quote and click the bookmark to open a new forum topic with the title, link, and quote preloaded.
        </p>
        <div class="flex flex-wrap items-center gap-3 pt-1">
          <a
            :href="bookmarkletHref"
            class="inline-flex min-h-10 cursor-grab items-center gap-2 rounded-full border border-accent bg-accent/10 px-4 py-2 text-sm font-semibold text-accent hover:bg-accent/15 active:cursor-grabbing"
            title="Drag this button to your Bookmarks Bar"
            @click.prevent
          >
            <Bookmark class="h-4 w-4" />
            Post to {{ siteName }}
          </a>
          <button
            type="button"
            class="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-theme-border px-4 py-2 text-sm font-medium text-content-muted hover:bg-app-bg hover:text-content"
            @click="copyBookmarklet"
          >
            <Copy class="h-4 w-4" />
            {{ copiedBookmarklet ? 'Copied!' : 'Copy bookmarklet URL' }}
          </button>
        </div>
      </div>

      <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
      <p v-if="saved" class="rounded-xl bg-success-subtle p-3 text-sm text-success">Settings saved.</p>

      <div>
        <button
          type="submit"
          :disabled="isSaving"
          class="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
        >
          <Save class="h-4 w-4" />
          {{ isSaving ? 'Saving...' : 'Save settings' }}
        </button>
      </div>
    </form>
  </section>
</template>
