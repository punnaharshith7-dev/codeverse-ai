const origin = process.env.API_INTERNAL_URL || 'http://127.0.0.1:8000'
export default {
  output: 'standalone',
  devIndicators: false,
  poweredByHeader: false,
  experimental: { cpus: 3, proxyClientMaxBodySize: '16mb', proxyTimeout: 65000 },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
        ],
      },
    ]
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: origin + '/api/:path*' }]
  },
}
