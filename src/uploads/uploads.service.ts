import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from '../users/user.types.js';

@Injectable()
export class UploadsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Who may see a photo: its owner, an admin, or a supervisor of the owner's
   * facility (admin-assigned facility_id, the same scope as /supervisor).
   */
  async canView(caller: AuthUser, ownerId: string): Promise<boolean> {
    if (caller.id === ownerId || caller.role === 'admin') return true;
    if (caller.role !== 'supervisor') return false;
    const [me, owner] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: caller.id }, select: { facilityId: true } }),
      this.prisma.user.findUnique({ where: { id: ownerId }, select: { facilityId: true } }),
    ]);
    return !!me?.facilityId && me.facilityId === owner?.facilityId;
  }
}
