import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

// O build vai direto para dentro da imagem do sistema (servido pelo backend do painel).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    outDir: "../iso/config/includes.chroot/opt/agentos/dashboard/ui",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    // em desenvolvimento, a API vem do backend Python rodando em 8080
    proxy: { "/api": { target: "http://127.0.0.1:8080", changeOrigin: false } },
  },
});
