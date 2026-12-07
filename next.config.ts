import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This workspace lives beside other node projects; pin tracing to this repo
  // so Next.js does not infer the parent directory as the monorepo root.
  outputFileTracingRoot: __dirname,
};

export default nextConfig;
