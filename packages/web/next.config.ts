import type { NextConfig } from 'next'

const config: NextConfig = {
  // 静的サイトとして書き出し、Cloudflare Pages に配置する
  output: 'export',
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  images: { unoptimized: true },
  // スクレイパーと共有するスキーマ（TypeScript のまま参照する）
  transpilePackages: ['@ariake/shared'],
  experimental: {
    cpus: 1,
    parallelServerBuildTraces: false,
    parallelServerCompiles: false,
    webpackBuildWorker: false,
  },
}

export default config
