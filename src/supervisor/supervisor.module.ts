import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SupervisorController } from './supervisor.controller.js';
import { SupervisorPolicy } from './supervisor.policy.js';
import { SupervisorService } from './supervisor.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [SupervisorController],
  providers: [SupervisorService, SupervisorPolicy],
})
export class SupervisorModule {}
