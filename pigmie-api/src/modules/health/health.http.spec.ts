import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Server } from 'node:http';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('Public health HTTP boundary (controlled database outage)', () => {
  let app: INestApplication;
  const checkHealth = jest.fn();
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: { checkHealth } }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => checkHealth.mockReset());
  it('keeps liveness available while readiness fails, without revealing diagnostics', async () => {
    checkHealth.mockRejectedValue(
      new Error('SYNTHETIC_PRIVATE_DATABASE_DIAGNOSTIC'),
    );
    const server = app.getHttpServer() as Server;
    const live = await request(server).get('/api/v1/health/live').expect(200);
    expect(live.body).toEqual({ status: 'ok' });
    expect(checkHealth).not.toHaveBeenCalled();
    const ready = await request(server).get('/api/v1/health').expect(503);
    expect(ready.body).toEqual({ status: 'unavailable' });
    expect(ready.text).not.toContain('SYNTHETIC_PRIVATE_DATABASE_DIAGNOSTIC');
  });
  it('reports recovery on the same process after the database becomes ready', async () => {
    checkHealth
      .mockRejectedValueOnce(new Error('Synthetic outage'))
      .mockResolvedValueOnce({ status: 'ok' });
    const server = app.getHttpServer() as Server;
    await request(server).get('/api/v1/health').expect(503);
    const recovered = await request(server).get('/api/v1/health').expect(200);
    expect(recovered.body).toEqual({ status: 'ok' });
  });
});
