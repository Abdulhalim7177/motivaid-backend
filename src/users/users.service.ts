import { Injectable, NotFoundException } from '@nestjs/common';
import { toProfileResponse, type ProfileResponse } from './user.types.js';
import { UsersRepository } from './users.repository.js';
import type { UpdateProfile } from './users.schemas.js';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async getProfile(userId: string): Promise<ProfileResponse> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundException('User not found');
    return toProfileResponse(user);
  }

  async updateProfile(userId: string, changes: UpdateProfile): Promise<ProfileResponse> {
    return toProfileResponse(await this.users.updateProfile(userId, changes));
  }
}
