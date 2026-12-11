<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { Mail, UserPlus } from 'lucide-vue-next';
import { useRoute, useRouter } from 'vue-router';
import { useSiteSettings } from '../composables/useSiteSettings';
import ModalShell from '../components/ui/ModalShell.vue';
import MarkdownPreview from '../components/common/MarkdownPreview.vue';
import groundRulesMd from '../content/docs/community-ground-rules.md?raw';

const route = useRoute();
const router = useRouter();
const { siteName, loadSiteSettings } = useSiteSettings();

const mode = ref<'login' | 'register'>(route.name === 'register' || route.query.mode === 'register' ? 'register' : 'login');
const email = ref('');
const fullName = ref('');
const inviteCode = ref(typeof route.query.code === 'string' ? route.query.code : '');
const website = ref('');
const code = ref('');
const isSending = ref(false);
const isVerifying = ref(false);
const message = ref('');
const error = ref('');
const stage = ref<'form' | 'code'>('form');
const isGroundRulesOpen = ref(false);

function switchMode(next: 'login' | 'register') {
  if (mode.value === next) return;
  mode.value = next;
  stage.value = 'form';
  code.value = '';
  message.value = '';
  error.value = '';
  const nextPath = next === 'register' ? '/register' : '/login';
  if (route.path !== nextPath) {
    router.replace({ path: nextPath, query: next === 'register' && inviteCode.value ? { code: inviteCode.value } : {} });
  }
}

async function requestLink() {
  isSending.value = true;
  message.value = '';
  error.value = '';
  try {
    const payload = mode.value === 'register'
      ? { mode: 'register', email: email.value, fullName: fullName.value, inviteCode: inviteCode.value, website: website.value }
      : { mode: 'login', email: email.value, website: website.value };

    const response = await fetch('/api/auth/request-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json() as { message?: string; error?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to send sign-in link.');
    message.value = data.message ?? 'A sign-in link and code are on their way.';
    code.value = '';
    stage.value = 'code';
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : 'Unable to send sign-in link.';
  } finally {
    isSending.value = false;
  }
}

async function verifyCode() {
  isVerifying.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value, code: code.value }),
    });
    const data = await response.json() as { matched?: boolean; error?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to verify code.');
    await router.replace(data.matched ? '/home' : '/access-request');
  } catch (verifyError) {
    error.value = verifyError instanceof Error ? verifyError.message : 'Unable to verify code.';
  } finally {
    isVerifying.value = false;
  }
}

function backToForm() {
  stage.value = 'form';
  code.value = '';
  message.value = '';
  error.value = '';
}

watch(() => route.name, (name) => {
  if (name === 'register') mode.value = 'register';
  else if (name === 'login') mode.value = 'login';
});

onMounted(loadSiteSettings);
</script>

<template>
  <section class="mx-auto max-w-md py-10 sm:py-16">
    <div class="rounded-3xl border border-theme-border bg-surface p-6 shadow-sm sm:p-8">
      <!-- Sign In / Register Switcher -->
      <div v-if="stage === 'form'" class="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-theme-border bg-app-bg p-1" role="tablist">
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'login'"
          class="min-h-11 rounded-xl px-4 py-2 text-sm font-semibold transition-colors"
          :class="mode === 'login' ? 'bg-surface text-accent shadow-xs' : 'text-content-muted hover:text-content'"
          @click="switchMode('login')"
        >
          Sign In
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'register'"
          class="min-h-11 rounded-xl px-4 py-2 text-sm font-semibold transition-colors"
          :class="mode === 'register' ? 'bg-surface text-accent shadow-xs' : 'text-content-muted hover:text-content'"
          @click="switchMode('register')"
        >
          Register
        </button>
      </div>

      <div class="mb-6">
        <div class="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/10 text-accent">
          <UserPlus v-if="mode === 'register' && stage === 'form'" class="h-5 w-5" />
          <Mail v-else class="h-5 w-5" />
        </div>
        <h2 class="text-2xl font-semibold tracking-tight text-content">
          <template v-if="stage === 'code'">Check your email</template>
          <template v-else-if="mode === 'register'">Join {{ siteName }}</template>
          <template v-else>Sign in to {{ siteName }}</template>
        </h2>
        <p v-if="stage === 'code'" class="mt-2 text-content-muted">
          Enter the 6-digit code we sent to <strong class="font-medium text-content">{{ email }}</strong>, or click the link in that email.
        </p>
        <p v-else-if="mode === 'register'" class="mt-2 text-content-muted">
          Create your member account. We’ll send a verification link and 6-digit code to your email — no password needed.
        </p>
        <p v-else class="mt-2 text-content-muted">
          Already a member? Enter your email and we’ll send you a secure sign-in link and code.
        </p>
      </div>

      <!-- Sign In / Register Form -->
      <form v-if="stage === 'form'" class="space-y-4" @submit.prevent="requestLink">
        <div class="sr-only" aria-hidden="true">
          <label>
            Website
            <input v-model="website" type="text" name="website" tabindex="-1" autocomplete="off" />
          </label>
        </div>

        <label v-if="mode === 'register'" class="block text-sm font-medium text-content">
          Full name
          <input
            v-model="fullName"
            type="text"
            required
            maxlength="100"
            autocomplete="name"
            class="mt-2 w-full rounded-xl border border-theme-border bg-surface px-4 py-3 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            placeholder="Jane Smith"
          />
          <span class="mt-1 block text-xs font-normal text-content-muted">
            Shown on your posts so your email address stays private.
          </span>
        </label>

        <label class="block text-sm font-medium text-content">
          Email address
          <input
            v-model="email"
            type="email"
            required
            autocomplete="email"
            class="mt-2 w-full rounded-xl border border-theme-border bg-surface px-4 py-3 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            placeholder="you@example.com"
          />
        </label>

        <label v-if="mode === 'register'" class="block text-sm font-medium text-content">
          Invite code <span class="font-normal text-content-muted">(optional)</span>
          <input
            v-model="inviteCode"
            type="text"
            maxlength="40"
            autocomplete="off"
            class="mt-2 w-full rounded-xl border border-theme-border bg-surface px-4 py-3 text-base uppercase tracking-wider text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            placeholder="e.g. FWTECH-ABC123"
          />
          <span class="mt-1 block text-xs font-normal text-content-muted">
            Enter an invite code for instant access, or leave blank to request admin approval.
          </span>
        </label>

        <p v-if="mode === 'register'" class="text-xs text-content-muted">
          By registering, you agree to our
          <button type="button" class="font-medium text-accent hover:underline" @click="isGroundRulesOpen = true">
            Community Ground Rules
          </button>.
        </p>

        <button
          type="submit"
          :disabled="isSending"
          class="w-full rounded-full bg-accent px-6 py-3 font-medium text-on-accent transition-all hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
        >
          {{ isSending ? 'Sending...' : (mode === 'register' ? 'Send verification link and code' : 'Send sign-in link and code') }}
        </button>

        <p class="pt-1 text-center text-sm text-content-muted">
          <template v-if="mode === 'login'">
            New here?
            <button type="button" class="font-medium text-accent hover:underline" @click="switchMode('register')">Register for an account</button>
          </template>
          <template v-else>
            Already have an account?
            <button type="button" class="font-medium text-accent hover:underline" @click="switchMode('login')">Sign in</button>
          </template>
        </p>
      </form>

      <!-- 6-digit Code Verification Form -->
      <form v-else class="space-y-4" @submit.prevent="verifyCode">
        <label class="block text-sm font-medium text-content">
          6-digit code
          <input
            v-model="code"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            pattern="\d{6}"
            maxlength="6"
            required
            autofocus
            class="mt-2 w-full rounded-xl border border-theme-border bg-surface px-4 py-3 text-center text-2xl tracking-[0.5em] text-content placeholder:text-content-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            placeholder="------"
          />
        </label>
        <button
          type="submit"
          :disabled="isVerifying || code.length !== 6"
          class="w-full rounded-full bg-accent px-6 py-3 font-medium text-on-accent transition-all hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
        >
          {{ isVerifying ? 'Verifying...' : (mode === 'register' ? 'Verify and complete registration' : 'Verify code') }}
        </button>
        <div class="flex justify-between text-sm">
          <button type="button" class="text-accent hover:underline" @click="requestLink">Resend code</button>
          <button type="button" class="text-content-muted hover:underline" @click="backToForm">Change details</button>
        </div>
      </form>

      <p v-if="message" class="mt-5 rounded-xl bg-accent/10 p-3 text-sm text-accent">{{ message }}</p>
      <p v-if="error" class="mt-5 rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
    </div>

    <ModalShell v-if="isGroundRulesOpen" title="Community Ground Rules" @close="isGroundRulesOpen = false">
      <MarkdownPreview :source="groundRulesMd" />
      <div class="mt-6 flex justify-end">
        <button
          type="button"
          class="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent hover:opacity-90"
          @click="isGroundRulesOpen = false"
        >
          Got it
        </button>
      </div>
    </ModalShell>
  </section>
</template>

