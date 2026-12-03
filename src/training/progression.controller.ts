import { Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ProgressionService } from './progression.service.js';

@ApiTags('training')
@ApiBearerAuth()
@Controller('training/progression')
export class ProgressionController {
  constructor(private readonly progression: ProgressionService) {}

  @Post()
  @HttpCode(200)
  @ApiOkResponse({
    description:
      'Re-evaluates the caller\'s training from their synced progress and assessments: advances the stage, ' +
      'updates the completion percentage and issues certificates that are due. Safe to call repeatedly.',
  })
  evaluate(@CurrentUser('id') userId: string) {
    return this.progression.evaluate(userId);
  }
}
