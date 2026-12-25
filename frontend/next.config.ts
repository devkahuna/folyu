import type { NextConfig } from 'next'
import { join } from 'node:path'

const appHost = process.env.APP_URL ? new URL(process.env.APP_URL).host : undefined
const local = process.env.LOCAL_STACK === '1'

// The backend and the shared code are part of this app, and live one folder up
const root = join(import.meta.dirname, '..')

const config: NextConfig = {
  // Fly's Docker image wants the small standalone server. `npm run build` on a machine keeps `next start` for the tests.
  ...(process.env.NEXT_STANDALONE === '1' ? { output: 'standalone' as const } : {}),
  outputFileTracingRoot: root,
  turbopack: { root },
  poweredByHeader: false,
  reactStrictMode: true,
  // `next dev` would write its own instructions into our AGENTS.md
  agentRules: false,
  // Packages with native code or their own way of loading files
  serverExternalPackages: ['postgres', 'sharp', '@sentry/node'],
  experimental: {
    globalNotFound: true,
    agentUpgrade: false,
    serverActions: { bodySizeLimit: '4mb', ...(appHost ? { allowedOrigins: [appHost] } : {}) },
  },
  ...(local && appHost ? { allowedDevOrigins: [appHost.split(':')[0]!] } : {}),
  // The landing page is a page of its own, built from landing/ by `npm run landing`
  rewrites: async () => ({ beforeFiles: [{ source: '/', destination: '/landing/index.html' }], afterFiles: [], fallback: [] }),
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
      ],
    },
    // Built files have their content's hash in the name, so they never change
    { source: '/landing/assets/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
  ],
}
export default config
