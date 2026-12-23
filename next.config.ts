import type { NextConfig } from "next";

const hostedPolicy = "sandbox allow-scripts allow-forms; default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Browsers need the GPU computer's address to share the login with it.
  env: { NEXT_PUBLIC_CBGPU_BUILDER_URL: process.env.CBGPU_BUILDER_URL ?? '', NEXT_PUBLIC_CBGPU_MINECRAFT_URL: process.env.CBGPU_MINECRAFT_URL ?? '' },
  output: process.env.CBGPU_WEB_STANDALONE==='1'?'standalone':undefined,
  experimental: { proxyClientMaxBodySize: '220mb' },
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  // @sparticuz/chromium ships a large native binary that Next.js's bundler
  // shouldn't try to trace/inline — it needs to stay a plain node_modules require.
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core', 'esbuild'],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'i.namu.wiki' },
      { protocol: 'https', hostname: 'fclbzjlcepoaifvcoxdw.supabase.co' },
      { protocol: 'https', hostname: 'api.dicebear.com', pathname: '/**' },
      { protocol: 'https', hostname: 'cbgpu.com', pathname: '/backend/storage/v1/object/public/**' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'i.scdn.co' },
    ],
  },
  async rewrites() {
    if(process.env.CBGPU_DEMO==='1')return []; 
    // Only public Supabase APIs are routed; Studio and Postgres stay private.
    // beforeFiles so it wins over an older APK left in public/downloads.
    return {beforeFiles:[{source:'/downloads/cbgpu.apk',destination:'/api/app-download'}], fallback:[], afterFiles:[{source:'/api/files/materials/:id/content',destination:'/api/ai-native-files/:id'}, {source:'/api/files/:path*',destination:'http://127.0.0.1:8421/:path*'}, { source: '/backend/functions/v1/contact', destination: '/api/contact' }, ...['auth', 'rest', 'storage', 'realtime', 'functions'].map(service => ({
      source: `/backend/${service}/v1/:path*`,
      destination: `http://127.0.0.1:54321/${service}/v1/:path*`,
    }))]};
  },
  async redirects() {
    return ['www.cbgpu.com', 'cbgpu.airhood.dev'].map(host => ({
      source: '/:path*', has: [{ type: 'host' as const, value: host }],
      destination: 'https://cbgpu.com/:path*', permanent: true,
    }));
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'Content-Security-Policy', value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        // Published user pages (overrides the CSP above). `sandbox` without allow-same-origin keeps them
        // away from CBGPU storage and cookies.
        source: '/hosted/:id',
        headers: [{ key: 'Content-Security-Policy', value: hostedPolicy }],
      },
      // The same sandbox on app subdomains: header rules match the address before the rewrite.
      ...(process.env.CBGPU_APPS_DOMAIN ? [{
        source: '/',
        has: [{ type: 'host' as const, value: 'app-[a-f0-9]{16}[.]' + process.env.CBGPU_APPS_DOMAIN.split('.').join('[.]') }],
        headers: [{ key: 'Content-Security-Policy', value: hostedPolicy }],
      }] : []),
      {
        // The Flutter app calls these same /api/* routes directly (see
        // cbgpu_app's lib/core/api_config.dart) instead of duplicating their
        // server-side logic — Flutter Web enforces CORS the same way any
        // browser does, so without this every one of those calls gets
        // silently blocked client-side despite the server responding fine
        // (confirmed: curl succeeds, but no Access-Control-Allow-Origin
        // header was ever set). Native builds (Android/iOS/desktop) aren't
        // subject to CORS at all, only the web target needs this. Every
        // route here already does its own auth checks internally (bearer
        // tokens, admin checks) — CORS only controls which origins' JS can
        // read the response, not authorization, so opening it doesn't
        // weaken anything those routes already enforce.
        // Cookie-authenticated session responses must never inherit public API CORS.
        // Avatars are public, immutable images that set their own cache headers.
        source: '/api/:path((?!auth/shared-session(?:/|$)|avatars/).*)',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization, x-cbgpu-auth, x-cbgpu-device, x-jwt' },
        ],
      },
      {
        source: '/api/ai/v1/contests/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, DELETE, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Authorization, Content-Type' },
        ],
      },
    ];
  },
};

export default nextConfig;
