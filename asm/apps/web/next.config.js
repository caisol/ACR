// apps/web/next.config.js
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  transpilePackages: ["@asm/db", "@asm/queue", "@asm/shared"],
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client", "bullmq"],
  },
  // Disable x-powered-by header
  poweredByHeader: false,
  // API body size limit for worker callbacks
  api: {
    bodyParser: {
      sizeLimit: "2mb",
    },
  },
};

module.exports = nextConfig;
