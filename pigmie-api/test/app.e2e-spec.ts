import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApplication } from '../src/app.setup';

// Full AppModule and real security pipeline; only the persistent database
// boundary is a controlled fixture. No real provider or financial data is used.
describe('Application HTTP end-to-end (isolated database and local signing provider)', () => {
  jest.setTimeout(60000);
  const id = '00000000-0000-4000-8000-000000000001';
  let app: INestApplication | undefined;
  let provider: Server | undefined;
  let server: Server;
  let origin: string;
  let privateKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
  const originalFetch = globalThis.fetch;
  let unavailable = false;
  const session = {
    active: true,
    hasVerifiedFactor: true,
    provisioningIdentity: false,
  };
  const staff = {
    id,
    authUserId: id,
    organizationId: id,
    branchId: null,
    role: 'org_admin',
    fullName: 'Synthetic Staff',
    isActive: true,
    twoFactorEnabled: true,
  };
  const query = jest.fn((sql: TemplateStringsArray) => {
    if (unavailable)
      return Promise.reject(new Error('SYNTHETIC_PRIVATE_DATABASE_DETAIL'));
    return Promise.resolve(
      sql.join('').includes('runtime_provider_session')
        ? [{ ...session }]
        : [{ ready: 1 }],
    );
  });
  const database = {
    $executeRaw: jest.fn(() => Promise.resolve(0)),
    $queryRaw: query,
    staff: { findUnique: jest.fn(() => Promise.resolve({ ...staff })) },
  };
  const tx = database as unknown as Prisma.TransactionClient;
  const prisma = {
    $transaction: jest.fn(
      (fn: (client: Prisma.TransactionClient) => Promise<unknown>) => fn(tx),
    ),
    runIdentity: jest.fn(
      (
        _authId: string,
        fn: (client: Prisma.TransactionClient) => Promise<unknown>,
      ) => fn(tx),
    ),
  };
  const token = (
    changes: Record<string, unknown> = {},
    signingKey = privateKey,
  ) =>
    new SignJWT({
      sub: id,
      role: 'authenticated',
      session_id: id,
      aal: 'aal2',
      iss: `${origin}/auth/v1`,
      aud: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 300,
      ...changes,
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'synthetic-e2e' })
      .sign(signingKey);

  beforeAll(async () => {
    const keys = await generateKeyPair('ES256');
    privateKey = keys.privateKey;
    const publicKey = {
      ...(await exportJWK(keys.publicKey)),
      kid: 'synthetic-e2e',
      alg: 'ES256',
    };
    provider = createServer((req, res) => {
      if (
        req.method !== 'GET' ||
        req.url !== '/auth/v1/.well-known/jwks.json'
      ) {
        res.writeHead(503).end();
        return;
      }
      res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ keys: [publicKey] }));
    });
    await new Promise<void>((resolve, reject) => {
      provider!.once('error', reject);
      provider!.listen(0, '127.0.0.1', resolve);
    });
    origin = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
    process.env.SUPABASE_URL = origin;
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== origin)
        return Promise.reject(
          new Error('External requests are forbidden in this fixture'),
        );
      return originalFetch(input, init);
    };
    const { AppModule } = await import('../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = module.createNestApplication();
    configureApplication(app);
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values())
      void job.stop();
    server = app.getHttpServer() as Server;
  });
  beforeEach(() => {
    jest.clearAllMocks();
    unavailable = false;
    session.active = true;
    session.hasVerifiedFactor = true;
    staff.isActive = true;
    staff.role = 'org_admin';
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      globalThis.fetch = originalFetch;
      await new Promise<void>((resolve, reject) => {
        if (!provider?.listening) {
          resolve();
          return;
        }
        provider.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it('uses the real prefix, security headers, CORS and no-store configuration', async () => {
    const result = await request(server)
      .get('/api/v1/health/live')
      .set('Origin', 'https://forged.example.test')
      .expect(200);
    expect(result.body).toEqual({ status: 'ok' });
    expect(result.headers['x-content-type-options']).toBe('nosniff');
    expect(result.headers['access-control-allow-origin']).toBe(
      'https://e2e.example.test',
    );
    await request(server).get('/health/live').expect(404);
    await request(server).get('/').expect(404);
    const denied = await request(server).get('/api/v1/customers').expect(401);
    expect(denied.headers['cache-control']).toContain('no-store');
  });
  it('keeps liveness available, sanitizes database failure and observes recovery', async () => {
    unavailable = true;
    await request(server).get('/api/v1/health/live').expect(200);
    const failed = await request(server).get('/api/v1/health').expect(503);
    expect(failed.text).not.toContain('SYNTHETIC_PRIVATE_DATABASE_DETAIL');
    unavailable = false;
    await request(server).get('/api/v1/health').expect(200);
  });
  it('rejects absent and malformed tokens before any database identity lookup', async () => {
    await request(server).get('/api/v1/customers').expect(401);
    await request(server)
      .get('/api/v1/customers')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
    expect(prisma.runIdentity).not.toHaveBeenCalled();
  });
  it('rejects an otherwise valid token signed by an untrusted key', async () => {
    const other = await generateKeyPair('ES256');
    await request(server)
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${await token({}, other.privateKey)}`)
      .expect(401);
    expect(prisma.runIdentity).not.toHaveBeenCalled();
  });
  it.each([
    { iss: 'https://forged.example.test/auth/v1' },
    { aud: 'forged' },
    { exp: 1 },
    { role: 'service_role' },
    { session_id: 'invalid' },
  ])(
    'checks signed token claims without trusting client assertions: %j',
    async (changes) => {
      await request(server)
        .get('/api/v1/customers')
        .set('Authorization', `Bearer ${await token(changes)}`)
        .expect(401);
      expect(prisma.runIdentity).not.toHaveBeenCalled();
    },
  );
  it('permits first-factor profile bootstrap but denies operational access and forged MFA headers', async () => {
    const bearer = `Bearer ${await token({ aal: 'aal1' })}`;
    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', bearer)
      .expect(200);
    expect(me.body).toMatchObject({ userType: 'staff', id });
    const denied = await request(server)
      .get('/api/v1/customers')
      .set('Authorization', bearer)
      .set('x-mfa-verified', 'true')
      .expect(403);
    expect(denied.body).toMatchObject({
      error: {
        code: 'MFA_REQUIRED',
        message: 'Verify your authenticator before accessing staff operations',
      },
    });
  });
  it('rejects revoked sessions, inactive staff and missing current factors', async () => {
    const bearer = `Bearer ${await token()}`;
    session.active = false;
    await request(server)
      .get('/api/v1/customers')
      .set('Authorization', bearer)
      .expect(401);
    session.active = true;
    staff.isActive = false;
    await request(server)
      .get('/api/v1/customers')
      .set('Authorization', bearer)
      .expect(401);
    staff.isActive = true;
    session.hasVerifiedFactor = false;
    await request(server)
      .get('/api/v1/customers')
      .set('Authorization', bearer)
      .expect(403);
  });
  it('reads current roles and runs real DTO validation before any customer write', async () => {
    const bearer = `Bearer ${await token()}`;
    staff.role = 'accountant';
    await request(server)
      .post('/api/v1/customers/bulk')
      .set('Authorization', bearer)
      .send({ customers: [] })
      .expect(403);
    staff.role = 'org_admin';
    await request(server)
      .post('/api/v1/customers/bulk')
      .set('Authorization', bearer)
      .send({ customers: [], openingBalance: 100 })
      .expect(400);
  });
  it('retains real global request throttling', async () => {
    let status = 200;
    for (let i = 0; i <= 300 && status !== 429; i++)
      status = (await request(server).get('/api/v1/health/live')).status;
    expect(status).toBe(429);
  });
  it('keeps both contact import endpoints unavailable to agents and accountants', async () => {
    const bearer = `Bearer ${await token()}`;
    for (const role of ['agent', 'accountant']) {
      staff.role = role;
      for (const path of ['preview', 'commit'])
        await request(server)
          .post(`/api/v1/customers/import/${path}`)
          .set('Authorization', bearer)
          .send({})
          .expect(403);
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('requires current MFA and rejects financial import kinds before business writes', async () => {
    await request(server)
      .post('/api/v1/customers/import/preview')
      .set('Authorization', `Bearer ${await token({ aal: 'aal1' })}`)
      .send({})
      .expect(403);
    await request(server)
      .post('/api/v1/customers/import/preview')
      .set('Authorization', `Bearer ${await token()}`)
      .send({
        kind: 'opening_balances',
        expectedOrganizationId: id,
        expectedActorId: id,
        rows: [{ row: 2, values: { fullName: 'Name', phone: '1234567890' } }],
      })
      .expect(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('denies an old import form bound to another organization even with a valid current session', async () => {
    await request(server)
      .post('/api/v1/customers/import/preview')
      .set('Authorization', `Bearer ${await token()}`)
      .send({
        kind: 'contacts',
        expectedOrganizationId: '00000000-0000-4000-8000-000000000002',
        expectedActorId: id,
        rows: [{ row: 2, values: { fullName: 'Name', phone: '1234567890' } }],
      })
      .expect(403);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
