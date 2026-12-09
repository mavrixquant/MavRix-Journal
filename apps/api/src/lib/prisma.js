import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis;

function createMockPrisma() {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d) => d?.data ?? {},
    createMany: async () => ({ count: 0 }),
    update: async (d) => d?.data ?? {},
    updateMany: async () => ({ count: 0 }),
    upsert: async (d) => d?.create ?? {},
    delete: async () => ({}),
    deleteMany: async () => ({ count: 0 }),
    count: async () => 0,
    aggregate: async () => ({}),
  };
  return new Proxy(
    {},
    {
      get: (_, prop) => {
        if (prop === '$transaction') {
          return async (arg) => (typeof arg === 'function' ? arg(createMockPrisma()) : []);
        }
        if (prop === '$connect' || prop === '$disconnect') return async () => {};
        if (prop === '$queryRaw' || prop === '$executeRaw') return async () => [];
        return noOp;
      },
    }
  );
}

let prismaInstance = globalForPrisma.prisma;
if (!prismaInstance) {
  try {
    prismaInstance = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  } catch {
    console.warn('[AI Studio] Database not connected — using mock');
    prismaInstance = createMockPrisma();
  }
}

export const prisma = prismaInstance;

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;