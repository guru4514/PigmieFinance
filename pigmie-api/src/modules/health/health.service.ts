import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class HealthService {
  private probe: Promise<void> | undefined;
  constructor(private readonly prisma: PrismaService) {}

  async checkHealth() {
    // Concurrent callers share a bounded read-only probe; no tenant data is read.
    this.probe ??= this.prisma
      .$transaction(
        async (tx) => {
          await tx.$executeRaw`SET TRANSACTION READ ONLY`;
          await tx.$executeRaw`SET LOCAL statement_timeout = '1500ms'`;
          await tx.$queryRaw`SELECT 1`;
        },
        { maxWait: 1000, timeout: 3000 },
      )
      .finally(() => {
        this.probe = undefined;
      });
    await this.probe;
    return { status: 'ok' as const };
  }
}
