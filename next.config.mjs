// Origen de los archivos: el navegador sube y ve fotos directo ahí.
const filesOrigin = process.env.AWS_ENDPOINT_URL_S3
  ? ` ${new URL(process.env.AWS_ENDPOINT_URL_S3).origin}`
  : '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Que `next dev` no escriba AGENTS.md: las reglas viven en .claude/rules.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Cabeceras de seguridad (T14, revisión ECC security-review).
  // Solo en producción: en desarrollo Next.js/React usan eval
  // (source maps / HMR) y una CSP sin 'unsafe-eval' rompe el
  // runtime dev — comprobado en T14: los 4 specs E2E fallaban con
  // "Evaluating a string as JavaScript violates CSP". En prod no
  // hay eval y la CSP aplica íntegra (verificado con next start).
  // 'unsafe-inline' en script/style es deuda documentada —
  // Next.js inyecta scripts/estilos inline en runtime y sin ella
  // la app no arranca; frame-ancestors/object-src/base-uri sí
  // quedan estrictos. Revisar en v1.5 con nonces de Next.
  async headers() {
    if (process.env.NODE_ENV !== 'production') return [];
    return [
      {
        // El modelo y su programa: cambian de nombre con cada versión.
        source: '/pose/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // Fotos de referencia del súper: casi nunca cambian.
        source: '/super/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              `img-src 'self' data: blob:${filesOrigin}`,
              "font-src 'self'",
              // blob: el video analizado se reproduce desde la memoria.
              "media-src 'self' blob:",
              `connect-src 'self'${filesOrigin}`,
              "frame-ancestors 'none'",
              "object-src 'none'",
              "base-uri 'self'",
            ].join('; '),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
