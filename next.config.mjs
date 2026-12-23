/** @type {import('next').NextConfig} */
const nextConfig = {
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
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://*.supabase.co",
              "font-src 'self'",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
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
