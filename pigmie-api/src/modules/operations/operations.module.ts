import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { OperationJobService } from './operation-job.service';
@Module({
  imports: [PrismaModule],
  providers: [OperationJobService],
  exports: [OperationJobService],
})
export class OperationsModule {}
