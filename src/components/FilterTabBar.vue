<script setup lang="ts">
import { Icon } from '@iconify/vue'

export interface FilterTab {
  name: string
  label: string
  /** Image shown before the label; null shows `fallbackIcon`. */
  image: string | null
}

const props = defineProps<{
  tabs: FilterTab[]
  modelValue: string
  label: string
  fallbackIcon: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <div
    class="filter-tab-bar transit-panel rounded-2xl p-1 pointer-events-auto"
    role="tablist"
    :aria-label="props.label"
    data-filter-tab-bar
  >
    <button
      v-for="tab in props.tabs"
      :key="tab.name"
      type="button"
      role="tab"
      :aria-selected="props.modelValue === tab.name"
      :disabled="props.disabled"
      :data-filter-tab="tab.name"
      class="filter-tab"
      :class="props.modelValue === tab.name ? 'filter-tab--active' : 'text-muted-foreground hover:text-foreground hover:bg-background/40'"
      @click="emit('update:modelValue', tab.name)"
    >
      <img
        v-if="tab.image"
        :src="tab.image"
        alt=""
        class="size-5 shrink-0 rounded-[3px] object-contain"
      >
      <Icon v-else :icon="props.fallbackIcon" :width="18" :height="18" class="shrink-0" />
      <span class="truncate">{{ tab.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.filter-tab-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.filter-tab {
  display: inline-flex;
  flex: 1 1 0;
  /* never truncate a label: a row that can't fit every tab wraps instead */
  min-width: max-content;
  height: 2.5rem;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0 0.5rem;
  border-radius: 0.75rem;
  font-size: 0.85rem;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 0.15s,
    color 0.15s;
}

/* filled in the selection colour: a background-coloured pill is invisible on the dark panel */
.filter-tab--active {
  background: var(--selection);
  color: var(--success-foreground);
  font-weight: 700;
  box-shadow:
    0 0 0 1px var(--selection),
    0 4px 14px -6px var(--selection);
}

.filter-tab:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
</style>
