<script setup lang="ts">
// O mascote em pixel art: corpo 16×10, olhos de 1×2 com os LEDs atrás de um difusor branco. Olhos brancos (o difusor)
// quando apagados, e na cor do estado quando acesos, como no Companion de verdade. Com `look`, a cor e a animação
// escolhidas no painel em vez das de fábrica.
import { STATE_INFO, type Look, type State } from '#shared/protocol'

const props = defineProps<{ face: State | 'off'; look?: Look }>()
const lit = computed(() => (props.look ? props.look.anim !== 'apagado' : props.face !== 'idle' && props.face !== 'off'))
const glowId = useId()
const label = computed(() =>
  props.face === 'off' || !lit.value
    ? 'Companion com os olhos apagados'
    : `Companion com os olhos em ${STATE_INFO[props.face].label.toLowerCase()}`,
)
</script>

<template>
  <svg
    class="clawd"
    :class="look ? ['look', look.anim] : face"
    :style="look ? { '--a': look.a, '--b': look.b } : undefined"
    viewBox="-1 -1 18 12"
    role="img"
    :aria-label="label"
  >
    <defs>
      <filter :id="glowId" x="-300%" y="-150%" width="700%" height="400%">
        <feGaussianBlur stdDeviation="0.35" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <path class="body" d="M2 0h12v4h2v2h-2v2h-1v2h-1v-2h-1v2h-1v-2H6v2H5v-2H4v2H3v-2H2V6H0V4h2z" />
    <g :filter="lit ? `url(#${glowId})` : undefined">
      <rect class="eye" x="4" y="2" width="1" height="2" />
      <rect class="eye" x="11" y="2" width="1" height="2" />
    </g>
  </svg>
</template>

<style scoped>
.clawd {
  display: block;
  width: 100%;
  height: auto;
  shape-rendering: crispEdges;
  overflow: visible;
}
.body {
  fill: var(--clawd);
}
.eye {
  fill: currentColor;
  color: var(--diffuser);
  transition: color 0.3s ease;
}
.thinking .eye {
  animation: think 1.2s ease-in-out infinite;
}
.done .eye {
  color: var(--green);
}
.question .eye {
  color: var(--blue);
  animation: pulse 1.6s ease-in-out infinite;
}
.error .eye {
  color: var(--red);
}
.look .eye {
  color: var(--a);
}
.look.apagado .eye {
  color: var(--diffuser);
}
.look.pulsar .eye {
  animation: pulse 1.6s ease-in-out infinite;
}
.look.alternar .eye {
  animation: swap 1.2s ease-in-out infinite;
}
.look.piscar .eye {
  animation: blink 1s step-end infinite;
}
@keyframes swap {
  0%,
  100% {
    color: var(--a);
  }
  50% {
    color: var(--b);
  }
}
@keyframes blink {
  50% {
    color: var(--diffuser);
  }
}
@keyframes think {
  0%,
  100% {
    color: var(--yellow);
  }
  50% {
    color: var(--orange);
  }
}
@keyframes pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .thinking .eye {
    animation: none;
    color: var(--orange);
  }
  .question .eye,
  .look .eye {
    animation: none;
  }
}
</style>
