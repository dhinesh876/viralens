/** @type {import('next').NextConfig} */
const API_URL = process.env.API_URL || 'http://localhost:4000';
export default {
  output: 'standalone',
  poweredByHeader: false,
  // Same-origin proxy: the auth cookie stays first-party and no CORS is needed.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
};
