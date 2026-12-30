import { env } from "node:process";
import { resolve } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

// Keep local traces free of upstream credential parameters.
env.X_LOCAL_EXPLORER = "false";
env.X_LOCAL_OBSERVABILITY = "false";

export default defineConfig({
  plugins: [tailwindcss(), cloudflare()],
  environments: {
    client: {
      build: {
        rollupOptions: {
          input: {
            main: resolve(import.meta.dirname, "index.html"),
            summary: resolve(import.meta.dirname, "summary.html"),
            notfound: resolve(import.meta.dirname, "404.html"),
          },
        },
      },
    },
  },
});
