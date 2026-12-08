import { OrgThrottlerGuard, TrackerRequest } from './org-throttler.guard';
import { Reflector } from '@nestjs/core';
import { ThrottlerStorageService } from '@nestjs/throttler';
import { INestApplication } from '@nestjs/common';
import { configureApplication } from '../../app.setup';

class TestableOrgThrottlerGuard extends OrgThrottlerGuard {
  tracker(request: TrackerRequest) {
    return this.getTracker(request);
  }
}

describe('OrgThrottlerGuard', () => {
  let guard: TestableOrgThrottlerGuard;

  beforeEach(() => {
    guard = new TestableOrgThrottlerGuard(
      [],
      new ThrottlerStorageService(),
      new Reflector(),
    );
  });

  it('should return org:organizationId when req.user has organizationId', async () => {
    const req = {
      user: {
        id: 'user-1',
        organizationId: 'org-123',
      },
    };
    const tracker = await guard.tracker(req);
    expect(tracker).toBe('org:org-123');
  });

  it('should fallback to ip:req.ips[0] when req.user is undefined and req.ips exists', async () => {
    const req = {
      ips: ['192.168.1.1', '10.0.0.1'],
      ip: '127.0.0.1',
    };
    const tracker = await guard.tracker(req);
    expect(tracker).toBe('ip:192.168.1.1');
  });

  it('should fallback to ip:req.ip when req.user is undefined and req.ips is empty or undefined', async () => {
    const req = {
      ips: [],
      ip: '127.0.0.1',
    };
    const tracker = await guard.tracker(req);
    expect(tracker).toBe('ip:127.0.0.1');
  });

  it('should fallback to ip when req.user has no organizationId', async () => {
    const req = {
      user: {
        type: 'unprovisioned',
      },
      ip: '10.0.0.5',
    };
    const tracker = await guard.tracker(req);
    expect(tracker).toBe('ip:10.0.0.5');
  });

  it('configures Express trust proxy safely in configureApplication without allowing unbounded true', () => {
    const prev = process.env.TRUST_PROXY;
    try {
      const set = jest.fn();
      const fakeApp = {
        getHttpAdapter: () => ({ getInstance: () => ({ set }) }),
        use: jest.fn(),
        enableCors: jest.fn(),
        useGlobalPipes: jest.fn(),
        useGlobalFilters: jest.fn(),
        setGlobalPrefix: jest.fn(),
      } as unknown as INestApplication;

      delete process.env.TRUST_PROXY;
      configureApplication(fakeApp);
      expect(set).toHaveBeenLastCalledWith('trust proxy', 1);

      process.env.TRUST_PROXY = 'true';
      configureApplication(fakeApp);
      expect(set).toHaveBeenLastCalledWith('trust proxy', 1);

      process.env.TRUST_PROXY = '2';
      configureApplication(fakeApp);
      expect(set).toHaveBeenLastCalledWith('trust proxy', 2);

      process.env.TRUST_PROXY = 'false';
      configureApplication(fakeApp);
      expect(set).toHaveBeenLastCalledWith('trust proxy', false);
    } finally {
      if (prev === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prev;
    }
  });
});
