<script setup lang="ts">
/** A spinner with a short line, for content that is still on its way. */
defineProps<{ label: string }>()
</script>

<template>
  <div class="loading-state" role="status">
    <span class="loading-orbit loading-orbit--small" aria-hidden="true"></span>
    <p>{{ label }}</p>
  </div>
</template>
