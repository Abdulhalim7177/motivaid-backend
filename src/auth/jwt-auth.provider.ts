import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { UsersRepository } from '../users/users.repository.js';
import type { AuthUser } from '../users/user.types.js';
import './auth.types.js';

/**
 * Verifies `Authorization: Bearer <access token>` with the module's
 * accessToken options, then loads the user on every request, so a
 * deactivated account or a role change takes effect at once.
 */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this, { order: 1 });
  }

  protected validate({ sub }: JwtClaims) {
    return sub ? this.users.findAuthUser(sub) : null;
  }
}
