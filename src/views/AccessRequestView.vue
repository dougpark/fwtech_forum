<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { signOutAndClearBrowserData } from '../lib/session';

const router = useRouter();
const fullName = ref('');
const inviteCode = ref('');
const message = ref('');
const isSubmitting = ref(false);
const submitted = ref(false);
const error = ref('');

const hasInviteCode = computed(() => inviteCode.value.trim().length > 0);

onMounted(async () => {
  const response = await fetch('/api/auth/me');
  if (!response.ok) return;
  const data = await response.json() as {
    matched?: boolean;
    accessRequestPending?: boolean;
    user?: { fullName?: string | null };
  };
  if (data.matched) {
    await router.replace('/home');
    return;
  }
  if (data.user?.fullName) fullName.value = data.user.fullName;
  if (data.accessRequestPending) submitted.value = true;
});

async function switchAccount() {
  await signOutAndClearBrowserData();
}

async function submitRequest() {
  isSubmitting.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/access-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: fullName.value,
        inviteCode: inviteCode.value,
        message: message.value,
      }),
    });
    const data = await response.json() as { error?: string; status?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to complete your request.');
    if (data.status === 'approved') {
      await router.replace('/home');
      return;
    }
    submitted.value = true;
  } catch (requestError) {
    error.value = requestError instanceof Error ? requestError.message : 'Unable to complete your request.';
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <section class="mx-auto max-w-md py-10 sm:py-16">
    <div class="rounded-3xl border border-theme-border bg-surface p-6 shadow-sm sm:p-8">
      <template v-if="!submitted">
        <h2 class="text-2xl font-semibold tracking-tight">Complete your account</h2>
        <p class="mt-2 text-content-muted">
          Enter your full name to join. If you have an invite code, you’ll get access right away; otherwise an administrator will review your request.
        </p>
        <form class="mt-8 space-y-4" @submit.prevent="submitRequest">
          <label class="block text-sm font-medium text-content">
            Full name
            <input
              v-model="fullName"
              required
              maxlength="100"
              autocomplete="name"
              placeholder="Jane Smith"
              class="mt-2 w-full rounded-xl border border-theme-border bg-surface px-4 py-3 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
            <span class="mt-1 block text-xs font-normal text-content-muted">
              Your name is shown on posts instead of your email address. You can adjust your display name anytime in My Account.
            </span>
          </label>
          <label class="block text-sm font-medium text-content">
            Invite code <span class="font-normal text-content-muted">(optional)</span>
            <input
              v-model="inviteCode"
              type="text"
              maxlength="40"
              autocomplete="off"
              placeholder="e.g. FWTECH-ABC123"
              class="mt-2 w-full rounded-xl border border-theme-border bg-surface px-4 py-3 text-base uppercase tracking-wider text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
          </label>
          <label v-if="!hasInviteCode" class="block text-sm font-medium text-content">
            Message <span class="font-normal text-content-muted">(optional)</span>
            <textarea
              v-model="message"
              rows="3"
              maxlength="1000"
              class="mt-2 w-full rounded-xl border border-theme-border bg-surface px-4 py-3 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
              placeholder="How do you know us, or why do you need access?"
            />
          </label>
          <div class="flex flex-col gap-3 sm:flex-row-reverse">
            <button type="submit" :disabled="isSubmitting" class="flex-1 rounded-full bg-accent px-6 py-3 font-medium text-on-accent hover:opacity-90 disabled:opacity-60">
              {{ isSubmitting ? 'Submitting...' : (hasInviteCode ? 'Join now' : 'Submit for review') }}
            </button>
            <button type="button" :disabled="isSubmitting" class="flex-1 rounded-full border border-accent px-6 py-3 font-medium text-accent hover:bg-accent/10 disabled:opacity-60" @click="switchAccount">
              Use a different email
            </button>
          </div>
        </form>
        <p v-if="error" class="mt-5 rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
      </template>
      <template v-else>
        <h2 class="text-2xl font-semibold tracking-tight">Request submitted</h2>
        <p class="mt-3 text-content-muted">Your account is being reviewed. An administrator will review it, and you'll get an email when it's approved.</p>
        <button type="button" class="mt-6 rounded-full border border-accent px-6 py-3 font-medium text-accent hover:bg-accent/10" @click="switchAccount">Use a different email</button>
      </template>
    </div>
  </section>
</template>
