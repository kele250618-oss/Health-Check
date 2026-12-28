<script setup lang="ts">
import { RouterView } from 'vue-router'
import { useSessionRevalidation } from '@/composables/useSessionRevalidation'
import { useTheme } from '@/composables/useTheme'

useSessionRevalidation()
useTheme()
</script>

<template>
  <RouterView />
</template>
