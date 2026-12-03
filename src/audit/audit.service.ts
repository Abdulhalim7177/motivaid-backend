import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Append-only audit trail: sign-ups, sign-ins, sync batches. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Never fails the request it describes: an audit write error is logged instead. */
  async log(userId: string | null, action: string, details?: Record<string, unknown>, tableName?: string, recordId?: string) {
    try {
      await this.prisma.auditLog.create({
        data: { userId, action, tableName, recordId, details: details as Prisma.InputJsonValue | undefined },
      });
    } catch (error) {
      this.logger.error('Audit write failed', { action, userId, error: String(error) });
    }
  }
}
