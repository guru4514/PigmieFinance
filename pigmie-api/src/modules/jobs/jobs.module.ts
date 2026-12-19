import { OperationsModule } from '../operations/operations.module';
import { Module } from '@nestjs/common';
import { ScheduledTasksService } from './scheduled-tasks.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule, OperationsModule],
  providers: [ScheduledTasksService],
})
export class JobsModule {}
