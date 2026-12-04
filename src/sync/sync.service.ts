import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkImageReference } from '../uploads/image-keys.js';
import { GradingError, gradeAssessment } from '../training/assessment-grading.js';
import { toTrainingContentResponse } from '../training/training.mapper.js';
import { toProfileResponse } from '../users/user.types.js';
import { rowSchema, serialize, toPrismaData } from './sync.columns.js';
import { PROFILE_COLUMNS } from './sync.profile.js';
import type { PullQuery, PushBody, SyncChange } from './sync.schemas.js';
import { SYNC_TABLES, TABLES, type TableSpec } from './sync.tables.js';

export type ChangeStatus = 'applied' | 'skipped' | 'rejected';

export interface ChangeResult {
  record_id: string;
  table: string;
  status: ChangeStatus;
  /**
   * skipped: `stale` (the server has a newer version), `duplicate` (already
   * issued), `not_found` (delete of a row the server never had).
   * rejected: `invalid`, `forbidden` (another user's row), `parent_missing`
   * (the case or profile it points at hasn't synced yet: retry later),
   * `invalid_reference`, `read_only` (a table only the server writes), `error`.
   */
  reason?: string;
  error?: string;
}

/** Assessments accepted per user and item per hour: guessing a quiz by brute force takes many more. */
const MAX_ATTEMPTS_PER_HOUR = 10;

/** Rows per table in one pull page. */
const PULL_PAGE_SIZE = 1000;
/**
 * `next_since` lags the pull's start by this much, so a write that began
 * before the pull but committed after it is still picked up next time.
 * Rows re-sent because of it are harmless: the app upserts by id.
 */
const PULL_OVERLAP_MS = 60_000;

// Prisma model delegates differ per table; the sync code only uses the calls below.
interface Delegate {
  updateMany(args: unknown): Promise<{ count: number }>;
  findUnique(args: unknown): Promise<Record<string, unknown> | null>;
  findFirst(args: unknown): Promise<Record<string, unknown> | null>;
  findMany(args: unknown): Promise<Record<string, unknown>[]>;
  create(args: unknown): Promise<unknown>;
}

const prismaCode = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  private readonly rowSchemas = new Map(
    SYNC_TABLES.map((table) => [table, rowSchema(TABLES[table].columns)] as const),
  );
  private readonly profileSchema = rowSchema(PROFILE_COLUMNS);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private delegate(model: string): Delegate {
    return (this.prisma as unknown as Record<string, Delegate>)[model];
  }

  // ------------------------------------------------------------------ push

  async push(userId: string, body: PushBody) {
    const results: ChangeResult[] = [];
    // In order: the app queues a case before its interventions, so parents land first.
    for (const change of body.changes) {
      results.push(await this.applySafely(userId, change));
    }
    const counts = results.reduce<Record<ChangeStatus, number>>(
      (acc, r) => ({ ...acc, [r.status]: acc[r.status] + 1 }),
      { applied: 0, skipped: 0, rejected: 0 },
    );
    await this.audit.log(userId, 'sync.push', counts);
    return { results, server_time: new Date().toISOString() };
  }

  private async applySafely(userId: string, change: SyncChange): Promise<ChangeResult> {
    try {
      if (change.table === 'profiles') return await this.applyProfile(userId, change);
      return await this.applyChange(userId, TABLES[change.table], change);
    } catch (error) {
      const code = prismaCode(error);
      if (code === 'P2003') return this.result(change, 'rejected', 'invalid_reference');
      // A CHECK constraint the validators didn't catch.
      if (code === 'P2004' || String(error).includes('violates check constraint')) {
        return this.result(change, 'rejected', 'invalid');
      }
      this.logger.error('Sync change failed', { table: change.table, recordId: change.record_id, error: String(error) });
      return this.result(change, 'rejected', 'error');
    }
  }

  private result(change: SyncChange, status: ChangeStatus, reason?: string, error?: string): ChangeResult {
    return { record_id: change.record_id, table: change.table, status, ...(reason && { reason }), ...(error && { error }) };
  }

  private async applyChange(userId: string, spec: TableSpec, change: SyncChange): Promise<ChangeResult> {
    if (spec.pullOnly) return this.result(change, 'rejected', 'read_only');
    const delegate = this.delegate(spec.model);
    const owner = { [spec.ownerField]: userId };
    const clientTime = change.client_updated_at ?? new Date();

    if (change.op === 'DELETE') {
      // Soft delete, so other devices learn about it on their next pull.
      const { count } = await delegate.updateMany({
        where: { id: change.record_id, ...owner, deletedAt: null },
        data: { deletedAt: new Date(), updatedAt: clientTime },
      });
      if (count) return this.result(change, 'applied');
      const existing = await delegate.findUnique({ where: { id: change.record_id }, select: { [spec.ownerField]: true } });
      if (existing && existing[spec.ownerField] !== userId) return this.result(change, 'rejected', 'forbidden');
      return this.result(change, 'skipped', 'not_found');
    }

    const parsed = this.rowSchemas.get(spec.table)!.safeParse(change.data ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return this.result(change, 'rejected', 'invalid', issues);
    }
    const row = parsed.data as Record<string, unknown>;

    for (const parent of spec.parents ?? []) {
      const parentId = row[parent.column] as string | null | undefined;
      if (parentId == null) {
        if (parent.optional) continue;
        return this.result(change, 'rejected', 'invalid', `${parent.column}: required`);
      }
      const found = await this.delegate(parent.model).findFirst({
        where: { id: parentId, [parent.ownerField]: userId },
        select: { id: true },
      });
      if (!found) return this.result(change, 'rejected', 'parent_missing', `${parent.column} ${parentId}`);
    }

    if (spec.table === 'vital_signs') {
      const problem = checkImageReference(row.blood_loss_image_uri, userId);
      if (problem) return this.result(change, 'rejected', 'invalid', problem);
    }
    if (spec.table === 'training_assessments') return this.applyAssessment(userId, spec, change, row);

    // The server owns ownership: whatever the app sent, the row belongs to the caller.
    const data = { ...toPrismaData(spec.columns, row), ...owner } as Record<string, unknown>;
    const updatedAt = (data.updatedAt as Date | undefined) ?? clientTime;
    data.updatedAt = updatedAt;

    // Last write wins: update only if ours is at least as new, in one conditional statement.
    const updated = await delegate.updateMany({
      where: { id: change.record_id, ...owner, updatedAt: { lte: updatedAt } },
      data,
    });
    if (updated.count) return this.result(change, 'applied');

    const existing = await delegate.findUnique({ where: { id: change.record_id }, select: { [spec.ownerField]: true } });
    if (existing) {
      return existing[spec.ownerField] === userId
        ? this.result(change, 'skipped', 'stale')
        : this.result(change, 'rejected', 'forbidden');
    }

    try {
      await delegate.create({ data: { ...data, id: change.record_id } });
      return this.result(change, 'applied');
    } catch (error) {
      if (prismaCode(error) !== 'P2002') throw error;
      return this.onUniqueConflict(userId, spec, change, data, updatedAt);
    }
  }

  /**
   * Training assessments are graded by the server and then immutable: the
   * app's score and pass flag are replaced by the grade worked out from the
   * answers or interventions in assessment_data, a re-push of an existing
   * assessment is a duplicate (never re-graded), and at most
   * MAX_ATTEMPTS_PER_HOUR are accepted per user and item. The count and the
   * insert run under a per-(user, item) lock, so parallel pushes can't overshoot.
   */
  private async applyAssessment(
    userId: string,
    spec: TableSpec,
    change: SyncChange,
    row: Record<string, unknown>,
  ): Promise<ChangeResult> {
    const existing = await this.prisma.trainingAssessment.findUnique({ where: { id: change.record_id }, select: { userId: true } });
    if (existing) return existing.userId === userId ? this.result(change, 'skipped', 'duplicate') : this.result(change, 'rejected', 'forbidden');

    const contentId = row.content_id as string | undefined;
    if (!contentId) return this.result(change, 'rejected', 'invalid', 'content_id: required');
    const content = await this.prisma.trainingContent.findFirst({
      where: { id: contentId, deletedAt: null },
      select: { contentType: true, contentData: true },
    });
    if (!content) return this.result(change, 'rejected', 'invalid', `content_id: unknown training content ${contentId}`);

    let graded;
    try {
      graded = gradeAssessment(content.contentType, content.contentData, row.assessment_data);
    } catch (error) {
      if (error instanceof GradingError) return this.result(change, 'rejected', 'invalid', `assessment_data: ${error.message}`);
      throw error;
    }
    const data = {
      ...toPrismaData(spec.columns, row),
      userId,
      id: change.record_id,
      score: graded.score,
      isPassed: graded.isPassed,
      assessmentData: { ...(row.assessment_data as object), ...graded.details, graded_by: 'server' },
      updatedAt: (row.updated_at as Date | undefined) ?? change.client_updated_at ?? new Date(),
    };

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${`assessment:${userId}:${contentId}`}))) AS locked`;
      // server_updated_at is set by the server and assessments are never updated, so it is the time it was accepted.
      const recent = await tx.trainingAssessment.count({
        where: { userId, contentId, serverUpdatedAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
      });
      if (recent >= MAX_ATTEMPTS_PER_HOUR) {
        return this.result(change, 'rejected', 'invalid', 'too many attempts at this item in the last hour');
      }
      try {
        await tx.trainingAssessment.create({ data: data as unknown as Prisma.TrainingAssessmentUncheckedCreateInput });
      } catch (error) {
        // The same id pushed twice at once: the other request created it.
        if (prismaCode(error) === 'P2002') return this.result(change, 'skipped', 'duplicate');
        throw error;
      }
      return this.result(change, 'applied');
    });
  }

  /** The id is new but a unique key matched: another device created the same logical row, or a concurrent push won. */
  private async onUniqueConflict(
    userId: string,
    spec: TableSpec,
    change: SyncChange,
    data: Record<string, unknown>,
    updatedAt: Date,
  ): Promise<ChangeResult> {
    if (!spec.naturalKey) return this.result(change, 'skipped', 'stale');
    if (spec.naturalKeyKeepsFirst) return this.result(change, 'skipped', 'duplicate');
    const keyWhere = Object.fromEntries(spec.naturalKey.fields.map((field) => [field, data[field]]));
    const { count } = await this.delegate(spec.model).updateMany({
      where: { ...keyWhere, [spec.ownerField]: userId, updatedAt: { lte: updatedAt } },
      data,
    });
    return count ? this.result(change, 'applied') : this.result(change, 'skipped', 'stale');
  }

  private async applyProfile(userId: string, change: SyncChange): Promise<ChangeResult> {
    // Only the caller's own profile, and only updates: accounts are created by /auth/register.
    if (change.op !== 'UPDATE' || change.record_id !== userId) return this.result(change, 'rejected', 'forbidden');
    const parsed = this.profileSchema.safeParse(change.data ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return this.result(change, 'rejected', 'invalid', issues);
    }
    // users.updated_at is the server's clock, so profile edits aren't compared by time: the latest push wins.
    await this.prisma.user.update({
      where: { id: userId },
      data: toPrismaData(PROFILE_COLUMNS, parsed.data as Record<string, unknown>),
    });
    return this.result(change, 'applied');
  }

  // ------------------------------------------------------------------ pull

  async pull(userId: string, query: PullQuery) {
    const startedAt = Date.now();
    const since = query.since;
    const tables: Record<string, Record<string, unknown>[]> = {};
    let hasMore = false;
    let nextSince = new Date(startedAt - PULL_OVERLAP_MS);

    for (const table of SYNC_TABLES) {
      const spec = TABLES[table];
      const rows = await this.delegate(spec.model).findMany({
        // A first sync gets live rows; later ones also get deletions, so the app can remove them.
        where: { [spec.ownerField]: userId, ...(since ? { serverUpdatedAt: { gte: since } } : { deletedAt: null }) },
        orderBy: [{ serverUpdatedAt: 'asc' }, { id: 'asc' }],
        take: PULL_PAGE_SIZE + 1,
      });
      if (rows.length > PULL_PAGE_SIZE) {
        rows.length = PULL_PAGE_SIZE;
        hasMore = true;
        const last = rows[rows.length - 1].serverUpdatedAt as Date;
        if (last < nextSince) nextSince = last;
      }
      tables[table] = rows.map((record) => ({
        id: record.id,
        [spec.ownerColumn]: record[spec.ownerField],
        ...serialize(spec.columns, record),
      }));
    }

    const content = await this.prisma.trainingContent.findMany({
      where: since ? { updatedAt: { gte: since } } : { deletedAt: null },
      orderBy: { sequenceOrder: 'asc' },
    });
    tables.training_content = content.map((row) => ({
      ...toTrainingContentResponse(row),
      deleted_at: row.deletedAt?.toISOString() ?? null,
    }));

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    tables.profiles = [{ ...toProfileResponse(user) }];

    return {
      server_time: new Date(startedAt).toISOString(),
      next_since: nextSince.toISOString(),
      has_more: hasMore,
      tables,
    };
  }
}
