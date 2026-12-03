<script setup lang="ts">
import { ref } from 'vue'
import { Trash2 } from '@lucide/vue'

/**
 * A row that can be swiped to the left to remove it. Vertical scrolling stays
 * with the page; a horizontal drag past a third of the width removes the row.
 */
defineProps<{ label: string }>()
const emit = defineEmits<{ remove: [] }>()

const offset = ref(0)
const dragging = ref(false)
const removing = ref(false)
let startX = 0
let startY = 0
let width = 1
/** Decided after the first few pixels: a horizontal swipe, or the page scrolling. */
let direction: 'horizontal' | 'vertical' | undefined
/** A swipe ends with a click on the row; that click must not open the person. */
let swallowClick = false

function down(event: PointerEvent): void {
  if (removing.value || event.button > 0) return
  startX = event.clientX
  startY = event.clientY
  width = (event.currentTarget as HTMLElement).offsetWidth || 1
  direction = undefined
  dragging.value = true
}

function move(event: PointerEvent): void {
  if (!dragging.value) return
  const dx = event.clientX - startX
  const dy = event.clientY - startY
  if (!direction) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
    direction = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
    if (direction === 'horizontal') {
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    }
  }
  if (direction !== 'horizontal') return
  offset.value = Math.min(0, dx)
}

function up(): void {
  if (!dragging.value) return
  dragging.value = false
  if (direction === 'horizontal') swallowClick = true
  if (-offset.value > width / 3) {
    removing.value = true
    offset.value = -width
    window.setTimeout(() => emit('remove'), 180)
  } else {
    offset.value = 0
  }
}

function click(event: MouseEvent): void {
  if (!swallowClick) return
  swallowClick = false
  event.stopPropagation()
  event.preventDefault()
}
</script>

<template>
  <div class="swipe-row" :class="{ 'swipe-row--removing': removing }">
    <div
      class="swipe-row__behind"
      :style="{ opacity: Math.min(1, -offset / 60) }"
      aria-hidden="true"
    >
      <Trash2 :size="20" />
      <span>{{ label }}</span>
    </div>
    <div
      class="swipe-row__front"
      :class="{ 'swipe-row__front--dragging': dragging }"
      :style="{ transform: offset ? `translateX(${offset}px)` : undefined }"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @click.capture="click"
    >
      <slot />
    </div>
  </div>
</template>
