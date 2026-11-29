import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// Front servi par Vite en dev (proxy vers le serveur Node), compilé dans web/dist pour la production.
const SERVEUR = `http://localhost:${process.env.PORT ?? 8080}`;

export default defineConfig({
  root: "web",
  plugins: [svelte()],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    host: true,
    port: 5173,
    proxy: { "/api": SERVEUR, "/ws": { target: SERVEUR, ws: true } },
  },
});
