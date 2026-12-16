import type { NextConfig } from "next";
import { resolve } from "node:path";
const config: NextConfig = {
  turbopack: { root: resolve(__dirname, "../..") },
  distDir: process.env.CAOSCE_BUILD_DIR ?? ".next",
  // Optional workaround for Windows static-generation directory races.
  experimental:
    process.env.CAOSCE_SINGLE_WORKER_BUILD === "true"
      ? { cpus: 1, staticGenerationMaxConcurrency: 1 }
      : undefined,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.CAOSCE_API_ORIGIN ?? "http://127.0.0.1:3001"}/api/:path*`,
      },
    ];
  },
  poweredByHeader: false,
};
export default config;
