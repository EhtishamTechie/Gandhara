import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/* global process */

/**
 * The first data each key page needs, requested from index.html itself so
 * it downloads alongside the app's code instead of after it has run.
 * The app picks the responses up through utils/earlyData.js.
 */
const EARLY_DATA = {
  '/': ['/api/hero-cards', '/api/heritage-book'],
  '/visit-taxila': ['/api/visit-places/all?limit=100']
}

/** Same value as CARD_SIZES in src/components/hero/heroCardImage.js. */
const HERO_CARD_SIZES = '(max-width: 767px) 46vw, (max-width: 1023px) 29vw, 24rem'

/**
 * Runs in the browser, inlined into index.html (so plain ES5). Starts the
 * page's data requests, and as soon as the hero cards are known starts
 * their first images too: the same URLs and sizes the carousel uses.
 */
function startEarlyData(config) {
  var path = location.pathname.replace(/\/+$/, '') || '/'
  var list = config.pages[path]
  if (!list || !window.fetch) return
  var early = (window.__early = {})

  // Mirrors heroCardImage(): getMediaUrl(url) + '?size=original'
  var heroImage = function (url) {
    if (!url) return ''
    var full = /^https?:\/\//i.test(url) ? url
      : url.indexOf('/uploads/') === 0 ? config.media + url
        : url.charAt(0) === '/' ? url
          : config.media + '/uploads/' + url
    return full + '?size=original'
  }
  var preloadHeroCards = function (cards) {
    // The first cards, and the last one, which peeks in at the left edge
    var shown = cards.slice(0, 4).concat(cards.length > 4 ? cards.slice(-1) : [])
    shown.forEach(function (card, i) {
      if (!card.image || !card.imageSmall) return
      var img = new Image()
      if (i === 0) img.fetchPriority = 'high'
      img.sizes = config.heroSizes
      img.srcset = heroImage(card.imageSmall) + ' 500w, ' + heroImage(card.image) + ' 1000w'
      img.src = heroImage(card.image)
    })
  }

  // Mirrors getImageUrl() and ImageLoader.getOptimizedUrl(url, size, 'avif')
  var imageUrl = function (p) {
    if (p.indexOf('http') === 0) return p
    var clean = p.replace(/^\//, '').replace(/\\/g, '/').replace(/^uploads\/uploads\//, 'uploads/')
    return config.media + '/' + (clean.indexOf('uploads/') === 0 ? clean : 'uploads/' + clean)
  }
  var avif = function (url, width) {
    if (/\.avif$/.test(url)) return url
    return url.replace(/\.(jpg|jpeg|png|webp|avif)$/i, '').replace('/uploads/products/', '/uploads/')
      .replace(/\/(original|compressed|thumbnails)\//g, '/') + '-' + width + 'w.avif'
  }
  // The walk's first scene: same order and filter as PilgrimsWalk (showOnWalk, walkOrder, newest)
  var preloadFirstScene = function (res) {
    var places = (Array.isArray(res) ? res : (res && res.visitPlaces) || []).filter(function (p) { return p.showOnWalk !== false })
    var order = function (p) { return typeof p.walkOrder === 'number' && isFinite(p.walkOrder) ? p.walkOrder : Infinity }
    places.sort(function (a, b) { return (order(a) - order(b)) || (new Date(b.createdAt) - new Date(a.createdAt)) })
    var first = places[0]
    if (!first || !first.image) return
    var url = imageUrl(first.image)
    var large = avif(url, 1200)
    var medium = avif(url, 800)
    var img = new Image()
    img.fetchPriority = 'high'
    img.sizes = '100vw'
    if (medium !== large) img.srcset = medium + ' 800w, ' + large + ' 1200w'
    img.src = large
  }

  list.forEach(function (api) {
    var request = (early[api] = fetch(config.api + api).then(function (res) {
      if (!res.ok) throw new Error(res.status)
      return res.json()
    }))
    request.catch(function () {})
    if (api === '/api/hero-cards') {
      request.then(function (data) { preloadHeroCards((data && data.cards) || []) }).catch(function () {})
    }
    if (api.indexOf('/api/visit-places/all') === 0) request.then(preloadFirstScene).catch(function () {})
  })
}

const earlyData = ({ apiBase, mediaBase }) => ({
  name: 'early-data',
  transformIndexHtml() {
    const config = { api: apiBase, media: mediaBase, pages: EARLY_DATA, heroSizes: HERO_CARD_SIZES }
    return [
      { tag: 'link', attrs: { rel: 'preconnect', href: new URL(apiBase).origin, crossorigin: '' }, injectTo: 'head-prepend' },
      { tag: 'script', children: `(${startEarlyData.toString()})(${JSON.stringify(config)});`, injectTo: 'head-prepend' }
    ]
  }
})

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiBase = (process.env.VITE_API_URL || env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '')
  // getMediaUrl() always uses the local backend in development
  const mediaBase = command === 'serve' ? 'http://localhost:5000' : apiBase
  return {
  plugins: [
    react(),
    tailwindcss(),
    earlyData({ apiBase, mediaBase })
  ],
  // Drop console/debugger statements in production builds (esbuild handles this)
  esbuild: {
    drop: ['console', 'debugger'],
    legalComments: 'none'
  },
  build: {
    // Use esbuild for minification (built into Vite, no extra dep needed)
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          'react-core': ['react', 'react-dom', 'react/jsx-runtime'],
          'react-router': ['react-router-dom'],
          'react-query': ['@tanstack/react-query'],
          'icons': ['lucide-react', 'react-icons'],
          'ui-libs': ['react-helmet-async', 'react-intersection-observer', 'react-scroll'],
          'image-libs': ['yet-another-react-lightbox'],
          'slider': ['swiper']
        },
        // Heroicons uses subpath imports (/24/outline) so Rollup auto-splits them
        // into tiny shared chunks named "ArrowLeftIcon-[hash].js" etc.
        // Force ONLY those pure-icon chunks into heroicons-[hash].js.
        // Do NOT rename component chunks that happen to import an icon.
        chunkFileNames: (chunkInfo) => {
          const ids = chunkInfo.moduleIds || [];
          const hasSrcComponent = ids.some(m => m.includes('/src/') && m.endsWith('.jsx'));
          const hasHeroicon = ids.some(m => m.includes('@heroicons'));
          // Pure heroicon chunk: has heroicon code but NO src/ React components
          if (hasHeroicon && !hasSrcComponent) {
            return 'assets/heroicons-[hash].js';
          }
          return 'assets/[name]-[hash].js';
        },
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    },
    // Optimize for Google Images
    assetsInlineLimit: 0, // Don't inline images
    // Lower chunk size warning limit to identify bloat
    chunkSizeWarningLimit: 500,
    // Enable CSS code splitting
    cssCodeSplit: true,
    // Source maps only for debugging
    sourcemap: false,
    // Target modern browsers for smaller bundles
    target: 'es2020'
  },
  // Ensure all public assets including videos are copied to dist
  publicDir: 'public',
  // Set base URL for production (adjust if your site is in a subdirectory)
  base: '/',
  server: {
    fs: {
      strict: false
    },
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false
      }
    }
  }
}
})
