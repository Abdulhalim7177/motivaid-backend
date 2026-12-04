import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { AuthorizationGuard, Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../users/user.types.js';
import { SupervisorPolicy } from './supervisor.policy.js';
import { SupervisorService, type CaseListQuery } from './supervisor.service.js';

const caseListSchema = z.object({
  status: z.enum(['active', 'closed']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.uuid().optional(),
});

/** Read-only supervision API: supervisors (own facility) and admins (all). Others get 403. */
@ApiTags('supervisor')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'Not a supervisor or admin' })
@Controller('supervisor')
// The authorization guard is applied here only (globalGuard: false), after the global authentication guard.
@UseGuards(AuthorizationGuard)
@Can(SupervisorPolicy, 'view')
export class SupervisorController {
  constructor(private readonly supervisor: SupervisorService) {}

  @Get('summary')
  @ApiOkResponse({ description: 'Case counts and per-midwife workload for the caller\'s scope' })
  summary(@CurrentUser() user: AuthUser) {
    return this.supervisor.summary(user);
  }

  @Get('cases')
  @ApiOkResponse({ description: 'Cases in scope, most recently updated first, paged with next_cursor' })
  cases(@CurrentUser() user: AuthUser, @Query({ schema: caseListSchema }) query: CaseListQuery) {
    return this.supervisor.cases(user, query);
  }
}
