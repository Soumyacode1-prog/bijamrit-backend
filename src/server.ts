import { createApp } from './app';
import { env } from './env';
import { prisma } from './prisma';

async function main() {
  // fail fast if the DB is unreachable
  await prisma.$connect();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`🪨  Bijamrit API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
