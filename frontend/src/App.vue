<script setup lang="ts">
import { RouterView } from 'vue-router'
import { useSessionRevalidation } from '@/composables/useSessionRevalidation'

useSessionRevalidation()
</script>

<template>
  <RouterView />
</template>
