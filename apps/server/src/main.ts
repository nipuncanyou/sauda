import { fileURLToPath } from 'node:url';
import { buildServer } from './server.js';

const { env } = process;
const production = env.NODE_ENV === 'production';
if (production && (env.SESSION_SECRET ?? '').length < 32) {
  console.error('SESSION_SECRET must be set to at least 32 characters in production.');
  process.exit(1);
}

const server = await buildServer({
  ...(env.SESSION_SECRET ? { sessionSecret: env.SESSION_SECRET } : {}),
  // Render sits behind Cloudflare, which overwrites this header. Anywhere else a caller could forge it.
  trustedIpHeader: env.RENDER ? 'cf-connecting-ip' : null,
  webRoot: fileURLToPath(new URL('../../web/dist', import.meta.url)),
  logger: true,
});
const port = await server.listen(Number(env.PORT) || 3000, '0.0.0.0');
console.log(`sauda is listening on ${port}`);

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal}: telling every room, then closing`);
    void server.stop(1000).finally(() => process.exit(0));
  });
}
