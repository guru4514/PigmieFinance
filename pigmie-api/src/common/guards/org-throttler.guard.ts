import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

export interface TrackerRequest {
  user?: { organizationId?: string; type?: string; id?: string };
  ips?: string[];
  ip?: string;
}

@Injectable()
export class OrgThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: TrackerRequest): Promise<string> {
    if (req.user?.organizationId) {
      return Promise.resolve(`org:${req.user.organizationId}`);
    }
    return Promise.resolve(`ip:${req.ips?.length ? req.ips[0] : req.ip}`);
  }
}
