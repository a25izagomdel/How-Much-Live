<script setup>
import { computed } from 'vue'

const props = defineProps({
  toast: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['dismiss', 'pause', 'resume'])

const isUrgent = computed(
  () => props.toast.type === 'error' || props.toast.type === 'warning'
)

const ariaRole = computed(() => (isUrgent.value ? 'alert' : 'status'))
const ariaLive = computed(() => (isUrgent.value ? 'assertive' : 'polite'))

const typeLabel = computed(() => {
  switch (props.toast.type) {
    case 'success':
      return 'Èxit'
    case 'error':
      return 'Error'
    case 'warning':
      return 'Avís'
    default:
      return 'Informació'
  }
})

const handleKeydown = (event) => {
  if (event.key === 'Escape') {
    emit('dismiss', props.toast.id)
  }
}
</script>

<template>
  <article
    class="hm-toast"
    :class="[`hm-toast--${toast.type}`, { 'hm-toast--paused': toast.paused }]"
    :role="ariaRole"
    :aria-live="ariaLive"
    aria-atomic="true"
    @mouseenter="emit('pause', toast.id)"
    @mouseleave="emit('resume', toast.id)"
    @focusin="emit('pause', toast.id)"
    @focusout="emit('resume', toast.id)"
    @keydown="handleKeydown"
  >
    <span class="hm-toast__icon" :aria-label="typeLabel" role="img">
      <!-- Success -->
      <svg
        v-if="toast.type === 'success'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9.5" />
        <path d="M8.5 12.5 10.8 14.8 15.8 9.5" />
      </svg>

      <!-- Error -->
      <svg
        v-else-if="toast.type === 'error'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9.5" />
        <path d="m15 9-6 6M9 9l6 6" />
      </svg>

      <!-- Warning -->
      <svg
        v-else-if="toast.type === 'warning'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3.5 21 19.5H3L12 3.5Z" />
        <path d="M12 10v4.2" />
        <circle cx="12" cy="16.8" r="0.7" fill="currentColor" stroke="none" />
      </svg>

      <!-- Info -->
      <svg
        v-else
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 11v5" />
        <circle cx="12" cy="8" r="0.8" fill="currentColor" stroke="none" />
      </svg>
    </span>

    <div class="hm-toast__body">
      <p v-if="toast.title" class="hm-toast__title">{{ toast.title }}</p>
      <p class="hm-toast__message">{{ toast.message }}</p>
    </div>

    <button
      type="button"
      class="hm-toast__close"
      aria-label="Tanca la notificació"
      @click="emit('dismiss', toast.id)"
    >
      <svg
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M5 5l10 10M15 5 5 15" />
      </svg>
    </button>

    <div
      v-if="!toast.persistent && toast.duration > 0"
      class="hm-toast__progress"
      :style="{ animationDuration: `${toast.duration}ms` }"
      aria-hidden="true"
    />
  </article>
</template>

<style scoped>
.hm-toast {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  width: 100%;
  padding: 13px 14px 15px 15px;
  border-radius: var(--radius-md);
  background: linear-gradient(
    145deg,
    rgba(13, 22, 34, 0.96) 0%,
    rgba(17, 30, 43, 0.96) 62%,
    rgba(24, 18, 51, 0.96) 100%
  );
  color: var(--color-text);
  border: 1.5px solid rgba(197, 160, 89, 0.34);
  border-left-width: 4px;
  box-shadow:
    0 14px 34px rgba(3, 6, 18, 0.58),
    0 0 18px rgba(197, 160, 89, 0.1);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  overflow: hidden;
  pointer-events: auto;
  transition: transform var(--transition-fast), box-shadow var(--transition-fast), border-color var(--transition-fast);
}

.hm-toast:hover {
  transform: translateY(-1px);
  box-shadow:
    0 18px 38px rgba(3, 6, 18, 0.66),
    0 0 22px rgba(197, 160, 89, 0.16);
}

.hm-toast--success {
  --toast-accent: var(--color-success);
  border-left-color: var(--color-success);
}

.hm-toast--error {
  --toast-accent: #e05a5a;
  border-left-color: #e05a5a;
}

.hm-toast--warning {
  --toast-accent: var(--color-warning);
  border-left-color: var(--color-warning);
}

.hm-toast--info {
  --toast-accent: #38bdf8;
  border-left-color: #38bdf8;
}

.hm-toast__icon {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  color: var(--toast-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.hm-toast__icon svg {
  width: 100%;
  height: 100%;
}

.hm-toast__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.hm-toast__title {
  font-family: var(--font-serif);
  font-size: var(--text-sm);
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--color-primary);
  line-height: 1.3;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.hm-toast__message {
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text);
  line-height: 1.42;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.hm-toast__close {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  margin: -3px -4px 0 0;
  padding: 5px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: color var(--transition-fast), background-color var(--transition-fast), border-color var(--transition-fast);
}

.hm-toast__close:hover {
  color: var(--color-primary-hover);
  background-color: rgba(197, 160, 89, 0.14);
  border-color: rgba(197, 160, 89, 0.45);
}

.hm-toast__close:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.hm-toast__close svg {
  width: 14px;
  height: 14px;
}

.hm-toast__progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background-color: var(--toast-accent);
  opacity: 0.78;
  transform-origin: left center;
  animation-name: toastCountdown;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

.hm-toast--paused .hm-toast__progress {
  animation-play-state: paused;
}

@keyframes toastCountdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hm-toast {
    transition: none;
  }

  .hm-toast__progress {
    animation: none;
    display: none;
  }
}
</style>
