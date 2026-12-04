import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from '../users/user.types.js';

const CLOSED = ['resolved', 'referred'];

/** Cases still in progress: no outcome yet and not closed. */
const activeCase: Prisma.PphCaseWhereInput = { outcome: null, status: { notIn: CLOSED } };

export interface CaseListQuery {
  status?: 'active' | 'closed';
  limit: number;
  cursor?: string;
}

/**
 * Read-only views across midwives for supervision. A supervisor sees the
 * midwives of their own facility; an admin sees everyone. Nothing here writes.
 *
 * Facility membership is `facility_id`, which only an admin sets (npm run
 * user:role). It is not `facility_location`: users edit that label themselves,
 * so scoping by it would let a supervisor read any facility by renaming theirs.
 */
@Injectable()
export class SupervisorService {
  constructor(private readonly prisma: PrismaService) {}

  /** The midwives whose cases the caller may see, or null for "everyone" (admin). */
  private async scope(caller: AuthUser): Promise<{ facility: string | null; where: Prisma.PphCaseWhereInput }> {
    if (caller.role === 'admin') return { facility: null, where: { deletedAt: null } };
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: caller.id }, select: { facilityId: true } });
    const facility = me.facilityId;
    if (!facility) {
      // No facility on the profile: nothing to supervise yet (never "everything").
      return { facility: null, where: { id: { in: [] } } };
    }
    return {
      facility,
      where: { deletedAt: null, midwife: { facilityId: facility, isActive: true } },
    };
  }

  async summary(caller: AuthUser) {
    const { facility, where } = await this.scope(caller);
    const count = (extra: Prisma.PphCaseWhereInput = {}) => this.prisma.pphCase.count({ where: { AND: [where, extra] } });
    const [total, active, resolved, referred, escalated, pphDetected] = await Promise.all([
      count(),
      count(activeCase),
      count({ outcome: 'resolved' }),
      count({ outcome: 'referred' }),
      count({ escalated: true }),
      count({ pphDetected: true }),
    ]);

    const perMidwife = await this.prisma.pphCase.groupBy({ by: ['midwifeId'], where, _count: { _all: true } });
    const activePerMidwife = await this.prisma.pphCase.groupBy({
      by: ['midwifeId'],
      where: { AND: [where, activeCase] },
      _count: { _all: true },
    });
    const names = await this.prisma.user.findMany({
      where: { id: { in: perMidwife.map((m) => m.midwifeId) } },
      select: { id: true, fullName: true },
    });
    const activeBy = new Map(activePerMidwife.map((m) => [m.midwifeId, m._count._all]));

    const highRisk = await count({ AND: [activeCase, { maternalProfile: { riskLevel: { in: ['high', 'critical'] } } }] });

    return {
      scope: caller.role === 'admin' ? { all_facilities: true } : { facility },
      cases: { total, active, resolved, referred, escalated, pph_detected: pphDetected, active_high_risk: highRisk },
      midwives: names
        .map((n) => ({
          id: n.id,
          full_name: n.fullName,
          cases: perMidwife.find((m) => m.midwifeId === n.id)?._count._all ?? 0,
          active: activeBy.get(n.id) ?? 0,
        }))
        .sort((a, b) => b.active - a.active || b.cases - a.cases),
    };
  }

  /** Cases newest first, keyset-paged by id within updated time. */
  async cases(caller: AuthUser, query: CaseListQuery) {
    const { where } = await this.scope(caller);
    const filter: Prisma.PphCaseWhereInput =
      query.status === 'active' ? activeCase : query.status === 'closed' ? { NOT: activeCase } : {};
    const rows = await this.prisma.pphCase.findMany({
      where: { AND: [where, filter] },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor && { cursor: { id: query.cursor }, skip: 1 }),
      include: {
        midwife: { select: { id: true, fullName: true } },
        maternalProfile: { select: { patientName: true, age: true, parity: true, riskLevel: true } },
      },
    });
    const page = rows.slice(0, query.limit);
    return {
      cases: page.map((c) => ({
        id: c.id,
        case_number: c.caseNumber,
        status: c.status,
        phase: c.phase,
        outcome: c.outcome,
        blood_loss_ml: c.bloodLossMl,
        shock_index: c.shockIndex,
        pph_detected: c.pphDetected,
        escalated: c.escalated,
        created_at: c.createdAt.toISOString(),
        updated_at: c.updatedAt.toISOString(),
        midwife: { id: c.midwife.id, full_name: c.midwife.fullName },
        patient: c.maternalProfile && {
          name: c.maternalProfile.patientName,
          age: c.maternalProfile.age,
          parity: c.maternalProfile.parity,
          risk_level: c.maternalProfile.riskLevel,
        },
      })),
      next_cursor: rows.length > query.limit ? page[page.length - 1].id : null,
    };
  }
}
