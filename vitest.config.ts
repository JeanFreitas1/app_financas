import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // next/server não tem campo "exports" e o pacote next é CommonJS sem index em
  // ./server, então o resolver ESM do Vitest não acha "next/server" (bare import
  // usado pelo next-auth). Apontamos para o arquivo real só no ambiente de teste.
  // Mesma solução para next/headers e next/navigation (usados por lib/workspace.ts).
  esbuild: {
    // Use React 19 automatic JSX transform so TSX files work without @vitejs/plugin-react
    jsx: "automatic",
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      "next/server": fileURLToPath(
        new URL("./node_modules/next/server.js", import.meta.url)
      ),
      "next/headers": fileURLToPath(
        new URL("./node_modules/next/headers.js", import.meta.url)
      ),
      "next/navigation": fileURLToPath(
        new URL("./node_modules/next/navigation.js", import.meta.url)
      ),
      "server-only": fileURLToPath(
        new URL("./test/stubs/server-only.ts", import.meta.url)
      ),
    },
  },
  test: {
    exclude: ["**/node_modules/**", "e2e/**"],
    globalSetup: ["./test/global-setup.ts"],
    setupFiles: ["./test/setup.ts"],
    hookTimeout: 120_000,   // startup do container no Windows
    fileParallelism: false, // 1 DB compartilhado -> sem corrida de TRUNCATE
    server: {
      // Força o Vite a transformar o next-auth (em vez de externalizar p/ Node),
      // para que o alias next/server -> next/server.js seja aplicado.
      deps: { inline: [/next-auth/, /@auth\//] },
    },
  },
});
