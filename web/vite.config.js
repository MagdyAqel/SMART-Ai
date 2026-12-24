import { execSync } from "node:child_process";
import { defineConfig } from "vite";
import { firebaseGate } from "./gate.js";

// رقم الإصدار ووقت البناء: يظهران في لوحة التحكم لمعرفة النسخة المنشورة فعلاً
let sha = (process.env.GITHUB_SHA || "").slice(0, 7);
try {
  sha ||= execSync("git rev-parse --short HEAD").toString().trim();
} catch {}

export default defineConfig({
  plugins: [firebaseGate()],
  define: { __BUILD__: JSON.stringify({ sha: sha || "dev", at: new Date().toISOString() }) },
  server: { port: 5173 },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 800, // حزمة Firebase وحدها ~740KB
    rollupOptions: {
      output: { manualChunks: { firebase: ["firebase/app", "firebase/auth", "firebase/firestore", "firebase/functions", "firebase/storage"] } },
    },
  },
});
