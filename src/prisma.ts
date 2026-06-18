import { PrismaClient } from '@prisma/client';

// Trim accidental whitespace/newlines that can sneak in when pasting the
// connection string into a hosting dashboard (a common cause of P1013).
const url = process.env.DATABASE_URL?.trim();

export const prisma = new PrismaClient({
  ...(url ? { datasources: { db: { url } } } : {}),
  log: process.env.NODE_ENV === 'production' ? ['error'] : ['warn', 'error'],
});
