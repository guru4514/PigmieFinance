import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool, type PoolConfig } from 'pg';

const STRIPPED_TLS_PARAMS = [
  'sslmode',
  'sslaccept',
  'sslcert',
  'sslrootcert',
  'sslkey',
];

export interface NonProductionDatabaseOptions {
  env?: NodeJS.ProcessEnv;
  caPath?: string;
  allowStaging?: boolean;
}

export function assertNonProductionDatabaseEnv(
  env: NodeJS.ProcessEnv = process.env,
  options: { allowStaging?: boolean } = {},
): string {
  const nodeEnv = env.NODE_ENV?.trim().toLowerCase();
  const appEnv = env.APP_ENV?.trim().toLowerCase();

  if (nodeEnv === 'production' || appEnv === 'production' || appEnv === 'prod') {
    throw new Error(
      'Refusing to run non-production database script in a production environment.',
    );
  }

  if (!options.allowStaging && appEnv === 'staging') {
    throw new Error(
      'Refusing to run development data migration script against staging.',
    );
  }

  const connectionString = env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL must be configured for non-production database scripts.',
    );
  }

  return connectionString;
}

export function buildVerifiedTlsPoolConfig(
  connectionString: string,
  caPath = resolve(__dirname, '../prisma/supabase-ca.crt'),
): PoolConfig {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.pathname ||
    url.pathname === '/'
  ) {
    throw new Error(
      'DATABASE_URL must be a valid PostgreSQL URL with host and database path.',
    );
  }

  for (const param of STRIPPED_TLS_PARAMS) {
    url.searchParams.delete(param);
  }

  let ca: string;
  try {
    ca = readFileSync(caPath, 'utf8');
  } catch {
    throw new Error(
      'Verified Supabase CA certificate (prisma/supabase-ca.crt) is required.',
    );
  }

  if (!ca.includes('BEGIN CERTIFICATE')) {
    throw new Error('Supabase CA certificate file is invalid.');
  }

  return {
    connectionString: url.toString(),
    connectionTimeoutMillis: 10_000,
    ssl: {
      rejectUnauthorized: true,
      ca,
    },
  };
}

export function createNonProductionPrisma(
  options: NonProductionDatabaseOptions = {},
): PrismaClient {
  const connectionString = assertNonProductionDatabaseEnv(options.env, {
    allowStaging: options.allowStaging,
  });
  const poolConfig = buildVerifiedTlsPoolConfig(
    connectionString,
    options.caPath,
  );
  const pool = new Pool(poolConfig);
  pool.on('error', () => {
    // Prevent uncaught Pool idle socket errors from hiding cleanup/exit handling.
  });

  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });
  const disconnect = prisma.$disconnect.bind(prisma);
  let closed = false;

  prisma.$disconnect = async () => {
    if (closed) return;
    closed = true;
    try {
      await disconnect();
    } finally {
      await pool.end();
    }
  };

  return prisma;
}
