import { randomBytes, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PASS_SCORE } from './assessment-grading.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toProfileResponse } from '../users/user.types.js';

export const STAGES = ['Beginner', 'Intermediate', 'Advanced'] as const;
/** The certificate for finishing the Advanced stage. */
export const MASTER_CERTIFICATE = 'E-MOTIVE Master';

/** Content that only counts as done with a passed assessment behind it. */
const ASSESSED_TYPES = new Set(['quiz', 'scenario']);

/** `CERT-` and 12 characters from a CSPRNG (no 0/O/1/I, so it can be read out over the phone). */
function newCertificateIdentifier(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(12);
  return 'CERT-' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Training stage, completion percentage and certificates are the server's to
 * decide, worked out afresh each time from the progress and assessments the app
 * has synced. Quiz and scenario items count only with a passed assessment, and
 * assessments are graded by the server on push (sync.service, assessment-grading),
 * so the app can't promote itself or earn a certificate with a claimed score.
 */
@Injectable()
export class ProgressionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async evaluate(userId: string) {
    const [user, content, progress, passed] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.trainingContent.findMany({ where: { deletedAt: null } }),
      this.prisma.trainingProgress.findMany({ where: { userId, deletedAt: null, status: 'Completed' } }),
      this.prisma.trainingAssessment.findMany({
        where: {
          userId,
          deletedAt: null,
          isPassed: true,
          score: { gte: PASS_SCORE },
          // Only results the server graded (rows from before grading existed don't count).
          assessmentData: { path: ['graded_by'], equals: 'server' },
        },
      }),
    ]);

    const completed = new Set(progress.map((p) => p.contentId));
    const bestScore = new Map<string, number>();
    for (const a of passed) bestScore.set(a.contentId, Math.max(a.score, bestScore.get(a.contentId) ?? 0));
    const isDone = (c: (typeof content)[number]) =>
      completed.has(c.id) && (!ASSESSED_TYPES.has(c.contentType) || bestScore.has(c.id));
    const stageDone = (stage: string) => {
      const items = content.filter((c) => c.stage === stage);
      return items.length > 0 && items.every(isDone);
    };

    // The stage follows from the data alone: the first stage not yet complete.
    // Nothing stored (an old stage value, a pushed one) is trusted.
    const previousIndex = STAGES.indexOf(user.currentTrainingStage as (typeof STAGES)[number]);
    let stageIndex = 0;
    while (stageIndex < STAGES.length - 1 && stageDone(STAGES[stageIndex])) stageIndex++;
    const stage = STAGES[stageIndex];
    const allStagesDone = STAGES.every(stageDone);

    const done = content.filter(isDone).length;
    const percentage = content.length ? Math.round((done / content.length) * 100) : 0;

    if (stage !== user.currentTrainingStage || percentage !== user.trainingCompletionPercentage) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { currentTrainingStage: stage, trainingCompletionPercentage: percentage },
      });
    }
    if (stageIndex > previousIndex) {
      await this.audit.log(userId, 'training.stage_advanced', { from: user.currentTrainingStage, to: stage });
    }

    const issued: string[] = [];
    if (allStagesDone) {
      const scores = content
        .filter((c) => c.stage === 'Advanced' && ASSESSED_TYPES.has(c.contentType))
        .map((c) => bestScore.get(c.id) ?? 0);
      const now = new Date();
      // The unique (user, type) key makes this safe to call twice at once: the second insert is skipped.
      const { count } = await this.prisma.certificate.createMany({
        data: [
          {
            id: randomUUID(),
            userId,
            certificateType: MASTER_CERTIFICATE,
            issueDate: now,
            score: scores.length ? Math.min(...scores) : null,
            identifier: newCertificateIdentifier(),
            createdAt: now,
            updatedAt: now,
          },
        ],
        skipDuplicates: true,
      });
      if (count) {
        issued.push(MASTER_CERTIFICATE);
        await this.audit.log(userId, 'training.certificate_issued', { type: MASTER_CERTIFICATE });
      }
    }

    const [fresh, certificates] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.certificate.findMany({ where: { userId, deletedAt: null }, orderBy: { issueDate: 'asc' } }),
    ]);
    return {
      profile: toProfileResponse(fresh),
      advanced_to: stageIndex > previousIndex ? stage : null,
      certificates_issued: issued,
      certificates: certificates.map((c) => ({
        id: c.id,
        user_id: c.userId,
        certificate_type: c.certificateType,
        issue_date: c.issueDate.toISOString(),
        score: c.score,
        certificate_url: c.certificateUrl,
        identifier: c.identifier,
        created_at: c.createdAt.toISOString(),
        updated_at: c.updatedAt.toISOString(),
        deleted_at: null,
      })),
    };
  }
}
