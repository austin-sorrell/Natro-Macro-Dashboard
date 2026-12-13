const backend = process.env.NATRO_BACKEND_ORIGIN || 'http://127.0.0.1:8000'
export default {
  poweredByHeader: false,
  devIndicators: false,
  async rewrites() {
    return ['/api/:path*', '/uploads/:path*'].map((source) => ({
      source,
      destination: backend + source,
    }))
  },
}
