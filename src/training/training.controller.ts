import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { TrainingService } from './training.service.js';

const stageSchema = z.enum(['Beginner', 'Intermediate', 'Advanced']).optional();

@ApiTags('training')
@ApiBearerAuth()
@Controller('training/content')
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @Get()
  @ApiOkResponse({ description: 'Training content, ordered by sequence' })
  list(@Query('stage', { schema: stageSchema }) stage?: 'Beginner' | 'Intermediate' | 'Advanced') {
    return this.training.list(stage);
  }

  @Get(':id')
  @ApiOkResponse({ description: 'One training content item' })
  get(@Param('id', { schema: z.uuid() }) id: string) {
    return this.training.get(id);
  }
}
