import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { toTrainingContentResponse } from './training.mapper.js';

@Injectable()
export class TrainingService {
  constructor(private readonly prisma: PrismaService) {}

  async list(stage?: string) {
    const rows = await this.prisma.trainingContent.findMany({
      where: { deletedAt: null, ...(stage && { stage }) },
      orderBy: { sequenceOrder: 'asc' },
    });
    return rows.map(toTrainingContentResponse);
  }

  async get(id: string) {
    const row = await this.prisma.trainingContent.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new NotFoundException('Training content not found');
    return toTrainingContentResponse(row);
  }
}
