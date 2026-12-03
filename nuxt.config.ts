import tailwindcss from '@tailwindcss/vite'

// SPA (ssr: false) com servidor Nitro: o navegador fala com o Companion pelo Web Bluetooth ou pela ponte local, e o
// servidor cuida das contas (Better Auth + MongoDB) e das músicas e presets salvos. Na Vercel, o Nitro vira funções.
export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  ssr: false,
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      title: 'Claude Code Companion',
      htmlAttrs: { lang: 'pt-BR' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        {
          name: 'description',
          content:
            'O mascote do Claude Code na sua mesa, com olhos de LED que mostram o que ele está fazendo. Painel pelo Bluetooth, músicas e presets.',
        },
        { name: 'theme-color', content: '#faf9f5', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#181715', media: '(prefers-color-scheme: dark)' },
        { name: 'color-scheme', content: 'light dark' },
        { name: 'application-name', content: 'Companion' },
        { name: 'apple-mobile-web-app-title', content: 'Companion' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { property: 'og:title', content: 'Claude Code Companion' },
        { property: 'og:description', content: 'Os olhos do Claude Code na sua mesa.' },
        { property: 'og:image', content: '/icon-512.png' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' },
        { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icon-192.png' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
    },
  },
  runtimeConfig: {
    databaseUrl: '',
    // NUXT_TRUST_PROXY=1 atrás de um proxy que reescreve os X-Forwarded-* (a Vercel)
    trustProxy: '0',
    siteUrl: '',
    // Google Analytics 4 (propriedade "Claude Code Companion"); só carrega depois do "Aceitar" (AnalyticsBanner)
    public: { gaId: 'G-N9SFCM95FV' },
  },
  // PWA: o service worker e a página offline nunca ficam presos em cache HTTP
  routeRules: {
    '/sw.js': { headers: { 'Cache-Control': 'no-cache' } },
    '/offline.html': { headers: { 'Cache-Control': 'no-cache' } },
    '/site.webmanifest': {
      headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
    },
  },
  nitro: {
    // O pedido de senha nova segura a resposta até 15 s (server/api/auth/[...all].ts)
    vercel: { functions: { maxDuration: 30 } },
  },
  vite: {
    plugins: [tailwindcss()],
  },
  typescript: { strict: true },
})
