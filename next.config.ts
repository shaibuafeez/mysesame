import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

// Pin Turbopack's workspace root to this directory. A stray package.json in a parent directory
// (~/package.json) otherwise makes Turbopack infer the wrong root and fail to resolve `tailwindcss`
// from globals.css.
const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  turbopack: { root: projectRoot },
  // HTML documents always revalidate: iOS Safari cached page shells for days, and a stale shell
  // points at old content-hashed JS. Hashed /_next/static assets keep their long immutable cache.
  async headers() {
    return [
      {
        source: '/((?!_next/|api/).*)',
        headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }],
      },
    ];
  },
};

export default nextConfig;
