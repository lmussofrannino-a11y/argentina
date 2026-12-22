import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  turbopack: {
    root: process.cwd(),
  },
  serverExternalPackages: ['sharp'],
  experimental: {
  },
};

export default nextConfig;
