// nuxt.config.ts
import tailwindcss from "@tailwindcss/vite"

// The prototype is a static SPA (demo data in the browser), published to GitHub Pages.
// NUXT_APP_BASE_URL is set by the Pages workflow to "/<repo>/"; locally it stays "/".
export default defineNuxtConfig({
  ssr: false,
  modules: ["@nuxt/fonts", "shadcn-nuxt", "@pinia/nuxt"],
  fonts: {
    families: [{ name: "Inter", provider: "google", weights: [400, 500, 600, 700, 800] }],
  },
  css: ["~/assets/css/tailwind.css"],
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: { include: ["lucide-vue-next", "vue-sonner", "vaul-vue", "xlsx"] },
  },
  components: [{ path: "~/components", pathPrefix: false }],
  imports: { imports: [{ from: "vue-sonner", name: "toast" }] },
  shadcn: { prefix: "", componentDir: "./app/components/ui" },
  app: {
    head: {
      htmlAttrs: { lang: "bg" },
      title: "Akasha Surf School",
      meta: [{ name: "viewport", content: "width=device-width, initial-scale=1" }],
      link: [{ rel: "icon", type: "image/svg+xml", href: "favicon.svg" }],
    },
  },
  compatibilityDate: "2025-04-06",
})
