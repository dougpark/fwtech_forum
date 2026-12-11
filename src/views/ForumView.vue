<script setup lang="ts">
import { MessageSquare } from 'lucide-vue-next';
</script>

<template>
  <section class="mx-auto max-w-2xl py-8 sm:py-12">
    <div class="rounded-3xl border border-theme-border bg-surface p-8 text-center shadow-sm">
      <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent">
        <MessageSquare class="h-7 w-7" />
      </div>
      <h2 class="mt-4 text-2xl font-semibold tracking-tight text-content">Community Forum</h2>
      <p class="mt-2 text-content-muted">
        Discussions, categories, threads, and replies are coming in the next milestone.
      </p>
      <RouterLink
        to="/home"
        class="mt-6 inline-flex items-center justify-center rounded-full border border-accent px-5 py-2.5 text-sm font-medium text-accent hover:bg-accent/10"
      >
        Back to Home
      </RouterLink>
    </div>
  </section>
</template>
