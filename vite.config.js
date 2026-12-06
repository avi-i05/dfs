import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  root: "client",
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        configure: proxy => proxy.on("proxyReq", proxyRequest => proxyRequest.removeHeader("origin")),
      },
    },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
