<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 首页的线路拓扑：嵌入一张独立的拓扑页（主题设置 topologyPageUrl，站内路径）。
 * 页面自己从公开接口取数据，并用 postMessage 报告内容高度，这里只负责摆放和调高度。
 */
const props = defineProps<{ src: string }>()

/** 只接受站内路径，避免设置里填了外站地址被嵌进首页。 */
const safeSrc = computed(() => (/^\/(?!\/)/.test(props.src) ? props.src : ''))
const height = ref(560)

function onMessage(event: MessageEvent): void {
  if (event.origin !== window.location.origin)
    return
  const data = event.data as { type?: unknown, height?: unknown } | null
  if (!data || data.type !== 'transit-topology-height' || typeof data.height !== 'number' || !Number.isFinite(data.height))
    return
  height.value = Math.max(200, Math.min(4000, Math.round(data.height)))
}

onMounted(() => window.addEventListener('message', onMessage))
onBeforeUnmount(() => window.removeEventListener('message', onMessage))
</script>

<template>
  <section v-if="safeSrc" class="relative z-1 scroll-mt-20 pointer-events-auto" aria-labelledby="topology-page-title">
    <div class="transit-panel overflow-hidden rounded-2xl">
      <header class="transit-divider flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2 sm:px-5">
        <div class="flex items-center gap-2">
          <Icon icon="tabler:route" :width="17" class="text-emerald-400" />
          <h2 id="topology-page-title" class="text-sm font-semibold">
            线路拓扑
          </h2>
        </div>
        <a
          :href="safeSrc"
          target="_blank"
          rel="noopener"
          class="transit-divider inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] text-slate-600 transition-colors hover:border-emerald-500/30 hover:text-slate-900 dark:text-slate-400 dark:hover:border-emerald-400/25 dark:hover:text-slate-200"
        >
          <Icon icon="tabler:arrows-maximize" :width="13" />
          <span>全屏</span>
        </a>
      </header>
      <iframe
        :src="`${safeSrc}#embed`"
        title="线路拓扑"
        class="block w-full border-0"
        :style="{ height: `${height}px` }"
      />
    </div>
  </section>
</template>
