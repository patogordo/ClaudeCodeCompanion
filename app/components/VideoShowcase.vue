<script setup lang="ts">
// "Veja funcionando": os vídeos de app/utils/videos.ts, ou os espaços reservados enquanto a lista estiver vazia.
// Os vídeos só tocam quando a pessoa aperta o play (controles do navegador), sem som automático.
import { VIDEOS, VIDEO_SLOTS } from '~/utils/videos'
import type { State } from '#shared/protocol'

const SLOT_FACES: State[] = ['thinking', 'done', 'question']
</script>

<template>
  <div class="grid gap-4 md:grid-cols-3">
    <template v-if="VIDEOS.length">
      <figure v-for="video in VIDEOS" :key="video.src" class="video-card m-0">
        <video
          class="aspect-video w-full rounded-2xl border border-line bg-band object-cover"
          :poster="video.poster"
          controls
          playsinline
          preload="none"
          :aria-label="video.title"
        >
          <source v-if="video.webm" :src="video.webm" type="video/webm" />
          <source :src="video.src" type="video/mp4" />
        </video>
        <figcaption class="mt-3 font-medium">{{ video.title }}</figcaption>
      </figure>
    </template>
    <template v-else>
      <div v-for="(title, i) in VIDEO_SLOTS" :key="title" class="video-card">
        <div
          class="relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-band"
        >
          <div class="w-2/5 opacity-90"><CompanionFace :face="SLOT_FACES[i]!" /></div>
          <span
            class="absolute bottom-3 left-3 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white/80 backdrop-blur"
            >Vídeo em breve</span
          >
        </div>
        <p class="mt-3 font-medium">{{ title }}</p>
      </div>
    </template>
  </div>
</template>
