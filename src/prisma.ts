import { PrismaClient } from '@prisma/client';

// A valid connection URL never contains whitespace, so strip ALL whitespace
// (spaces, tabs, newlines) that can sneak in when pasting into a hosting
// dashboard — a common cause of P1013 "invalid domain character".
const url = process.env.DATABASE_URL?.replace(/\s+/g, '');

export const prisma = new PrismaClient({
  ...(url ? { datasources: { db: { url } } } : {}),
  log: process.env.NODE_ENV === 'production' ? ['error'] : ['warn', 'error'],
});
