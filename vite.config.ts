import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
export default defineConfig({
  plugins: [
    svelte(),
    {
      name: "build-marker",
      transformIndexHtml: (html) =>
        html.replaceAll(
          "%LITTLESQUARES_BUILD%",
          process.env.LITTLESQUARES_BUILD || "development",
        ),
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(
      process.env.LITTLESQUARES_VERSION || "development",
    ),
    __BUILD_ID__: JSON.stringify(process.env.LITTLESQUARES_BUILD || "development"),
    __SOURCE_SHA__: JSON.stringify(
      process.env.LITTLESQUARES_SOURCE || "development",
    ),
  },
  server: { host: "127.0.0.1", port: 4398, strictPort: true },
  preview: {
    host: "127.0.0.1",
    port: Number(process.env.PORT || 4398),
    strictPort: true,
  },
  // the preview worker is its own module file next to the app: same origin, so worker-src 'self'
  worker: { format: "es" },
  build: {
    target: "es2022",
    // never inline a picture as a data url: the page only shows images from its own origin
    assetsInlineLimit: 0,
    license: { fileName: "licenses.md" },
    rolldownOptions: {
      preserveEntrySignatures: "strict",
      input: { app: "index.html", sw: "src/sw.ts" },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "sw"
            ? "[name].js"
            : "assets/[name]-[hash].js",
        postBanner: "/* Bundled dependency licenses: /licenses.md */",
      },
    },
  },
});
