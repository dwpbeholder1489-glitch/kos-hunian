const bannerFonts = [
  './node_modules/@fontsource/inter/files/inter-latin-400-normal.woff',
  './node_modules/@fontsource/inter/files/inter-latin-700-normal.woff',
];

export default {
  ...(process.env.CODEX_PREVIEW_HOST && { allowedDevOrigins: [process.env.CODEX_PREVIEW_HOST], devIndicators: false }),
  async headers() {
    return [{
      source: '/owner-terminal/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Cache-Control', value: 'private, no-store' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ],
    }, {
      source: '/assistant-connect',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Cache-Control', value: 'no-store' },
      ],
    }];
  },
  outputFileTracingIncludes: {
    '/api/link-banner': bannerFonts,
    '/api/link-banner/image': bannerFonts,
  },
};
