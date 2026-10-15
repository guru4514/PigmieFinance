import { OrgThrottlerGuard, TrackerRequest } from './org-throttler.guard';
import { Reflector } from '@nestjs/core';
import { ThrottlerStorageService } from '@nestjs/throttler';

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
});
