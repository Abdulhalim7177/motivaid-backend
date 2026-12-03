import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service.js';
import { updateProfileSchema, type UpdateProfile } from './users.schemas.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOkResponse({ description: 'The signed-in user profile' })
  me(@CurrentUser('id') userId: string) {
    return this.users.getProfile(userId);
  }

  @Patch()
  @ApiOkResponse({ description: 'The updated profile' })
  update(@CurrentUser('id') userId: string, @Body({ schema: updateProfileSchema }) body: UpdateProfile) {
    return this.users.updateProfile(userId, body);
  }
}
