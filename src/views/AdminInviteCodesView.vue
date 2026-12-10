<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ChevronDown, ChevronRight, Copy, Plus, Trash2 } from 'lucide-vue-next';

interface Redemption {
  id: number;
  userId: number;
  email: string;
  fullName: string | null;
  displayName: string;
  redeemedAt: string | null;
}

interface InviteCodeItem {
  id: number;
  code: string;
  label: string | null;
  maxUses: number | null;
  usesCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string | null;
  redemptions: Redemption[];
}

const codes = ref<InviteCodeItem[]>([]);
const isLoading = ref(false);
const isCreating = ref(false);
const error = ref('');
const message = ref('');

const newCode = ref('');
const newLabel = ref('');
const newMaxUses = ref('');
const newExpiresAt = ref('');
const expandedId = ref<number | null>(null);

async function loadCodes() {
  isLoading.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/admin/invite-codes');
    if (!response.ok) throw new Error('Unable to load invite codes.');
    codes.value = await response.json() as InviteCodeItem[];
  } catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : 'Unable to load invite codes.';
  } finally {
    isLoading.value = false;
  }
}

async function createCode() {
  isCreating.value = true;
  error.value = '';
  message.value = '';
  try {
    const response = await fetch('/api/admin/invite-codes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: newCode.value.trim() || undefined,
        label: newLabel.value.trim() || undefined,
        maxUses: newMaxUses.value.trim() ? Number(newMaxUses.value) : null,
        expiresAt: newExpiresAt.value ? new Date(`${newExpiresAt.value}T23:59:59`).toISOString() : null,
      }),
    });
    const data = await response.json() as InviteCodeItem & { error?: string };
    if (!response.ok) throw new Error(data.error ?? 'Unable to create invite code.');
    codes.value.unshift(data);
    newCode.value = '';
    newLabel.value = '';
    newMaxUses.value = '';
    newExpiresAt.value = '';
    message.value = `Invite code ${data.code} created.`;
  } catch (createError) {
    error.value = createError instanceof Error ? createError.message : 'Unable to create invite code.';
  } finally {
    isCreating.value = false;
  }
}

async function toggleActive(item: InviteCodeItem) {
  error.value = '';
  message.value = '';
  const nextActive = !item.isActive;
  const response = await fetch(`/api/admin/invite-codes/${item.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isActive: nextActive }),
  });
  const data = await response.json() as { error?: string; isActive?: boolean };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to update invite code.';
    return;
  }
  item.isActive = Boolean(data.isActive);
  message.value = item.isActive ? `Invite code ${item.code} activated.` : `Invite code ${item.code} deactivated.`;
}

async function deleteCode(item: InviteCodeItem) {
  if (!confirm(`Delete invite code ${item.code}? This also removes its redemption history.`)) return;
  error.value = '';
  message.value = '';
  const response = await fetch(`/api/admin/invite-codes/${item.id}`, { method: 'DELETE' });
  const data = await response.json() as { error?: string };
  if (!response.ok) {
    error.value = data.error ?? 'Unable to delete invite code.';
    return;
  }
  codes.value = codes.value.filter((entry) => entry.id !== item.id);
  message.value = `Invite code ${item.code} deleted.`;
}

async function copyCode(code: string) {
  error.value = '';
  try {
    await navigator.clipboard.writeText(code);
    message.value = `Copied invite code ${code}.`;
  } catch {
    error.value = 'Could not copy automatically. Please select the code and copy it manually.';
  }
}

function statusOf(item: InviteCodeItem): { label: string; cls: string } {
  if (!item.isActive) return { label: 'Inactive', cls: 'bg-app-bg text-content-muted' };
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()) {
    return { label: 'Expired', cls: 'bg-warning-subtle text-warning' };
  }
  if (item.maxUses !== null && item.usesCount >= item.maxUses) {
    return { label: 'Limit reached', cls: 'bg-warning-subtle text-warning' };
  }
  return { label: 'Active', cls: 'bg-success-subtle text-success' };
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString() : '—';
}

onMounted(loadCodes);
</script>

<template>
  <section class="space-y-8">
    <div>
      <h2 class="text-2xl font-semibold tracking-tight">Invite Codes</h2>
      <p class="mt-2 text-content-muted">Create invite codes for lectures or referrals so new members can join immediately, and see who redeemed each code.</p>
    </div>

    <p v-if="error" class="rounded-xl bg-danger-subtle p-3 text-sm text-danger">{{ error }}</p>
    <p v-if="message" class="rounded-xl bg-success-subtle p-3 text-sm text-success">{{ message }}</p>

    <form class="rounded-3xl border border-theme-border bg-app-bg/50 p-5 space-y-4" @submit.prevent="createCode">
      <h3 class="text-base font-semibold text-content">Create new invite code</h3>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm font-medium text-content">
          Code <span class="font-normal text-content-muted">(optional — auto-generated if blank)</span>
          <input
            v-model="newCode"
            type="text"
            maxlength="40"
            placeholder="e.g. SPRING-2026"
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base uppercase tracking-wider text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
          />
        </label>
        <label class="block text-sm font-medium text-content">
          Label <span class="font-normal text-content-muted">(optional)</span>
          <input
            v-model="newLabel"
            type="text"
            maxlength="120"
            placeholder="e.g. April Lecture Attendees"
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
          />
        </label>
        <label class="block text-sm font-medium text-content">
          Max uses <span class="font-normal text-content-muted">(blank for unlimited)</span>
          <input
            v-model="newMaxUses"
            type="number"
            min="1"
            step="1"
            placeholder="Unlimited"
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
          />
        </label>
        <label class="block text-sm font-medium text-content">
          Expires on <span class="font-normal text-content-muted">(optional)</span>
          <input
            v-model="newExpiresAt"
            type="date"
            class="mt-1.5 w-full rounded-xl border border-theme-border bg-surface px-3 py-2.5 text-base text-content focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm"
          />
        </label>
      </div>
      <div>
        <button
          type="submit"
          :disabled="isCreating"
          class="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-60"
        >
          <Plus class="h-4 w-4" />
          {{ isCreating ? 'Creating...' : 'Create invite code' }}
        </button>
      </div>
    </form>

    <div class="space-y-3">
      <p v-if="isLoading" class="text-sm text-content-muted">Loading invite codes...</p>
      <p v-else-if="!codes.length" class="rounded-3xl border border-theme-border bg-surface p-6 text-content-muted">No invite codes yet. Create one above to share with new members.</p>
      <div v-for="item in codes" :key="item.id" class="rounded-3xl border border-theme-border bg-surface p-5 shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <code class="rounded-lg bg-app-bg px-2.5 py-1 text-sm font-semibold tracking-wider text-content">{{ item.code }}</code>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-full border border-theme-border px-2.5 py-1 text-xs font-medium text-content-muted hover:bg-app-bg hover:text-content"
                @click="copyCode(item.code)"
              >
                <Copy class="h-3.5 w-3.5" />
                Copy
              </button>
              <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusOf(item).cls">
                {{ statusOf(item).label }}
              </span>
            </div>
            <p v-if="item.label" class="text-sm text-content-muted">{{ item.label }}</p>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-content-muted">
              <span>
                Uses: <strong class="text-content">{{ item.usesCount }}</strong>{{ item.maxUses !== null ? ` / ${item.maxUses}` : ' (unlimited)' }}
              </span>
              <span v-if="item.expiresAt">Expires: {{ new Date(item.expiresAt).toLocaleDateString() }}</span>
              <span>Created: {{ formatDate(item.createdAt) }}</span>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-full border border-theme-border px-3 py-1.5 text-sm font-medium text-content hover:bg-app-bg"
              @click="expandedId = expandedId === item.id ? null : item.id"
            >
              <component :is="expandedId === item.id ? ChevronDown : ChevronRight" class="h-4 w-4" />
              Usage ({{ item.redemptions.length }})
            </button>
            <button
              type="button"
              class="rounded-full border border-theme-border px-3 py-1.5 text-sm font-medium hover:bg-app-bg"
              @click="toggleActive(item)"
            >
              {{ item.isActive ? 'Deactivate' : 'Activate' }}
            </button>
            <button
              type="button"
              class="rounded-full p-2 text-danger hover:bg-danger-subtle"
              aria-label="Delete invite code"
              title="Delete invite code"
              @click="deleteCode(item)"
            >
              <Trash2 class="h-4 w-4" />
            </button>
          </div>
        </div>

        <div v-if="expandedId === item.id" class="mt-4 space-y-2 border-t border-theme-border pt-4">
          <p v-if="!item.redemptions.length" class="text-sm text-content-muted">No one has used this invite code yet.</p>
          <ul v-else class="divide-y divide-theme-border rounded-2xl border border-theme-border bg-app-bg/50">
            <li v-for="redemption in item.redemptions" :key="redemption.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <div>
                <span class="font-medium text-content">{{ redemption.displayName }}</span>
                <span v-if="redemption.fullName && redemption.fullName !== redemption.displayName" class="text-content-muted"> ({{ redemption.fullName }})</span>
                <span class="ml-2 text-xs text-content-muted">{{ redemption.email }}</span>
              </div>
              <span class="text-xs text-content-muted">{{ formatDate(redemption.redeemedAt) }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>
