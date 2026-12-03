import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ProgressionController } from './progression.controller.js';
import { ProgressionService } from './progression.service.js';
import { TrainingController } from './training.controller.js';
import { TrainingService } from './training.service.js';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [TrainingController, ProgressionController],
  providers: [TrainingService, ProgressionService],
})
export class TrainingModule {}
