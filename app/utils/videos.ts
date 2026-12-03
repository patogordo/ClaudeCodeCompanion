// Vídeos da seção "Veja funcionando" da página inicial. Para publicar um, ponha o arquivo (MP4 em H.264, e se quiser
// também WebM) e a imagem de capa em public/videos/ e acrescente aqui. Lista vazia: aparecem os espaços reservados.
export interface Video {
  title: string // o que o vídeo mostra, em uma linha
  src: string // ex.: '/videos/pensando.mp4'
  webm?: string // ex.: '/videos/pensando.webm'
  poster: string // ex.: '/videos/pensando.jpg' (16:9, mesma proporção do vídeo)
}

export const VIDEOS: Video[] = []

// Os espaços reservados enquanto não há vídeos: um por estado que vale a pena ver de perto
export const VIDEO_SLOTS = ['O Claude pensando', 'Resposta pronta, com som', 'Uma dúvida, em azul'] as const
