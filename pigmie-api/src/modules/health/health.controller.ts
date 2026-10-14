import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  getLiveness() {
    return { status: 'ok' as const };
  }

  @Get()
  async getHealth() {
    try {
      return await this.healthService.checkHealth();
    } catch {
      // Never include driver/provider diagnostics, even without the global filter.
      throw new ServiceUnavailableException({ status: 'unavailable' });
    }
  }
}
