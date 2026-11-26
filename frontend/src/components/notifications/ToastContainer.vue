<script setup>
import { onBeforeUnmount } from 'vue'
import { useNotification } from '../../composables/useNotification'
import ToastNotification from './ToastNotification.vue'

const { toasts, dismiss, pause, resume, clear } = useNotification()

onBeforeUnmount(() => {
  clear()
})
</script>

<template>
  <section
    class="hm-toast-container"
    aria-label="Notificacions"
  >
    <TransitionGroup name="toast-slide" tag="div" class="hm-toast-stack">
      <ToastNotification
        v-for="item in toasts"
        :key="item.id"
        :toast="item"
        @dismiss="dismiss"
        @pause="pause"
        @resume="resume"
      />
    </TransitionGroup>
  </section>
</template>

<style scoped>
.hm-toast-container {
  position: fixed;
  top: var(--space-4);
  right: var(--space-4);
  z-index: 2600;
  width: min(390px, calc(100vw - 2rem));
  pointer-events: none;
}

.hm-toast-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.toast-slide-enter-active,
.toast-slide-leave-active {
  transition:
    opacity 0.24s ease,
    transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}

.toast-slide-move {
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.toast-slide-enter-from {
  opacity: 0;
  transform: translate3d(24px, 0, 0) scale(0.97);
}

.toast-slide-leave-to {
  opacity: 0;
  transform: translate3d(24px, -4px, 0) scale(0.97);
}

@media (max-width: 600px) {
  .hm-toast-container {
    top: var(--space-3);
    right: var(--space-3);
    left: var(--space-3);
    width: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .toast-slide-enter-active,
  .toast-slide-leave-active,
  .toast-slide-move {
    transition: none;
  }
}
</style>
