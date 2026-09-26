// vitest.config.ts
import { defineConfig } from "vitest/config"
import { fileURLToPath, URL } from "node:url"

process.env.TZ = "Europe/Sofia"
const app = fileURLToPath(new URL("./app", import.meta.url))

export default defineConfig({
  resolve: { alias: { "~": app, "@": app } },
  test: { environment: "node", include: ["app/**/*.test.ts"] },
})
