import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// Front servi par Vite en dev (proxy vers le serveur Node), compilé dans web/dist pour la production.
// En dev, le serveur écoute sur PORT_SERVEUR (8080 par défaut) : PORT peut être imposé à Vite par l'aperçu.
const SERVEUR = `http://localhost:${process.env.PORT_SERVEUR ?? 8080}`;

export default defineConfig({
  root: "web",
  plugins: [svelte()],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    host: true,
    port: 5173,
    // xfwd : le serveur voit l'adresse réelle d'un téléphone passant par Vite (code d'accès, IHM-07)
    proxy: { "/api": { target: SERVEUR, xfwd: true }, "/ws": { target: SERVEUR, ws: true, xfwd: true } },
  },
});
