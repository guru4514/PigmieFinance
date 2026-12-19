import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';

export type OperationalJob =
  'overdue_installments' | 'provisioning_reconciliation';
export interface JobSummary {
  processed: number;
  failed: number;
}

@Injectable()
export class OperationJobService {
  constructor(private readonly prisma: PrismaService) {}

  async run(job: OperationalJob, operation: () => Promise<JobSummary>) {
    const id = randomUUID();
    try {
      await this.prisma
        .$executeRaw`SELECT public.runtime_job_started(${id}::uuid, ${job})`;
    } catch {
      throw new Error('Operational job evidence is unavailable');
    }
    let summary: JobSummary;
    try {
      summary = await operation();
    } catch {
      await this.finish(id, job, { processed: 0, failed: 1 }).catch(
        () => undefined,
      );
      throw new Error('Scheduled operation failed');
    }
    await this.finish(id, job, summary);
    return summary;
  }

  private async finish(id: string, job: OperationalJob, summary: JobSummary) {
    if (
      ![summary.processed, summary.failed].every(
        (value) =>
          Number.isSafeInteger(value) && value >= 0 && value <= 10000000,
      )
    )
      throw new Error('Invalid operational summary');
    const outcome = summary.failed ? 'failed' : 'succeeded';
    try {
      await this.prisma
        .$executeRaw`SELECT public.runtime_job_finished(${id}::uuid, ${job}, ${outcome}, ${summary.processed}::integer, ${summary.failed}::integer)`;
    } catch {
      throw new Error('Operational job completion is unconfirmed');
    }
  }
}
