import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
