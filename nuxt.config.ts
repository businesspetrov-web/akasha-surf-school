// nuxt.config.ts
import tailwindcss from "@tailwindcss/vite"

// The prototype is a static SPA (demo data in the browser), published to GitHub Pages.
// PAGES_BASE_URL is set by the Pages workflow to "/<repo>/" at build time; locally it stays "/".
// (NUXT_APP_BASE_URL is a runtime override and breaks prerendering of the SPA shell.)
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
    baseURL: (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PAGES_BASE_URL || "/",
    head: {
      htmlAttrs: { lang: "bg" },
      title: "Akasha Surf School",
      meta: [{ name: "viewport", content: "width=device-width, initial-scale=1" }],
      link: [{ rel: "icon", type: "image/svg+xml", href: "favicon.svg" }],
    },
  },
  // A pure SPA: generate only the app shell (index.html; the Pages workflow copies it to 404.html
  // so deep links work). Prerendering every page under a sub-path base produces redirect stubs.
  hooks: {
    "prerender:routes"(ctx) {
      ctx.routes.clear()
      ctx.routes.add("/")
    },
  },
  compatibilityDate: "2025-04-06",
})
