import { fileURLToPath } from 'node:url';

export default {
  output: 'standalone',
  experimental: { cpus: 2 },
  outputFileTracingRoot: fileURLToPath(new URL('..', import.meta.url))
};
