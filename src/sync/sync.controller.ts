import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { pullQuerySchema, pushSchema, type PullQuery, type PushBody } from './sync.schemas.js';
import { SyncService } from './sync.service.js';

@ApiTags('sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /** Applies queued offline changes. Each change gets its own status; one bad row never blocks the rest. */
  @Post('push')
  @HttpCode(200)
  @ApiOkResponse({ description: 'A status per change: applied, skipped (stale/duplicate) or rejected' })
  push(@CurrentUser('id') userId: string, @Body({ schema: pushSchema }) body: PushBody) {
    return this.sync.push(userId, body);
  }

  /** The caller's rows changed since `since` (all live rows without it), plus training content and profile. */
  @Get('pull')
  @ApiOkResponse({ description: 'Changed rows per table, next_since for the next pull, and has_more' })
  pull(@CurrentUser('id') userId: string, @Query({ schema: pullQuerySchema }) query: PullQuery) {
    return this.sync.pull(userId, query);
  }
}
