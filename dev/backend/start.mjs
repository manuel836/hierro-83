/**
 * Levanta un equivalente local de Neon y se queda atendiendo el acceso.
 * Todo vive en memoria: cada arranque empieza de cero. Ctrl+C lo apaga.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { CreateBucketCommand, PutBucketPolicyCommand, S3Client } from '@aws-sdk/client-s3';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { toNodeHandler } from 'better-auth/node';
import { emailOTP, jwt } from 'better-auth/plugins';
import pg from 'pg';
import { migrate } from '../../scripts/migrate.mjs';
import { BLOB_TOKEN, BLOB_URL, startBlob } from './blob.mjs';

const DB = 'postgres://postgres:local@127.0.0.1:54330/postgres';
const AUTH = 'http://127.0.0.1:54333/neondb/auth';
const MAIL = 'http://127.0.0.1:54324';

const compose = (args, env = {}) =>
  execFileSync('docker', ['compose', ...args], {
    cwd: import.meta.dirname,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
const down = () => compose(['--profile', 'api', 'down', '-v', '-t', '1']);

down();
compose(['up', '-d', '--wait', 'db', 'files', 'mail']);
const setup = new pg.Client({ connectionString: DB });
await setup.connect();
await setup.query(fs.readFileSync(`${import.meta.dirname}/neon-roles.sql`, 'utf8'));
await setup.end();

const s3 = new S3Client({
  endpoint: 'http://127.0.0.1:54332',
  region: 'us-east-2',
  forcePathStyle: true,
  credentials: { accessKeyId: 'local-access', secretAccessKey: 'local-secret-key' },
});
for (const Bucket of ['progress-photos', 'set-videos']) {
  await s3.send(new CreateBucketCommand({ Bucket }));
}
// Como `public_read` en Neon: las ilustraciones se ven sin firma.
await s3.send(new CreateBucketCommand({ Bucket: 'exercise-images' }));
await s3.send(
  new PutBucketPolicyCommand({
    Bucket: 'exercise-images',
    Policy: JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: '*',
          Action: 's3:GetObject',
          Resource: 'arn:aws:s3:::exercise-images/*',
        },
      ],
    }),
  }),
);

const auth = betterAuth({
  baseURL: AUTH,
  secret: 'solo-para-desarrollo-local-0123456789',
  database: new pg.Pool({
    connectionString: DB,
    options: '-c search_path=neon_auth',
  }),
  trustedOrigins: ['http://localhost:3000'],
  advanced: {
    cookiePrefix: 'neon-auth',
    useSecureCookies: true,
    database: { generateId: 'uuid' },
  },
  rateLimit: { enabled: false },
  // Como en Neon Auth: correo y contraseña, con el correo verificado.
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    minPasswordLength: 8,
  },
  plugins: [
    emailOTP({
      async sendVerificationOTP({ email, otp }) {
        const res = await fetch(`${MAIL}/api/v1/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            From: { Email: 'acceso@hierro83.local' },
            To: [{ Email: email }],
            Subject: 'Tu código de acceso',
            Text: `Tu código es ${otp}`,
          }),
        });
        if (!res.ok) throw new Error(`Mailpit respondió ${res.status}`);
      },
    }),
    jwt({
      jwt: {
        expirationTime: '15m',
        definePayload: ({ user }) => ({ ...user, role: 'authenticated' }),
      },
      // Neon firma con EdDSA; aquí ES256, que PostgREST también acepta.
      jwks: { keyPairConfig: { alg: 'ES256' }, jwksPath: '/.well-known/jwks.json' },
    }),
  ],
});
await (await getMigrations(auth.options)).runMigrations();
const server = createServer(toNodeHandler(auth));
await new Promise((resolve) => server.listen(54333, '127.0.0.1', resolve));
const jwks = await (await fetch(`${AUTH}/.well-known/jwks.json`)).text();
await migrate(DB);
await startBlob();
compose(['--profile', 'api', 'up', '-d', 'api'], { JWKS: jwks });

console.log(`
Listo. Copia esto a .env.local:

DATABASE_URL=${DB}
NEON_AUTH_BASE_URL=${AUTH}
NEON_DATA_API_URL=http://127.0.0.1:54331
AWS_ENDPOINT_URL_S3=http://127.0.0.1:54332
AWS_REGION=us-east-2
AWS_ACCESS_KEY_ID=local-access
AWS_SECRET_ACCESS_KEY=local-secret-key
VERCEL_BLOB_API_URL=${BLOB_URL}
BLOB_READ_WRITE_TOKEN=${BLOB_TOKEN}
NEXT_PUBLIC_APP_URL=http://localhost:3000
CLOUDFLARE_ACCOUNT_ID=local
CLOUDFLARE_AI_TOKEN=local

Los correos con el código llegan a ${MAIL}
Las pantallas de IA se ven, pero para que conteste pon GEMINI_API_KEY o tus claves de Cloudflare.
`);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    down();
    process.exit(0);
  });
}
