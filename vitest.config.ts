import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests import app code the way the app does, through the "@/..." path alias from tsconfig.json.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
});
