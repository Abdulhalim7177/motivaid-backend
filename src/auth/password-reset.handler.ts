import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationRegistry, PasswordResetHandler, type PasswordResetLink } from '@nestjs/authentication';
import { UsersRepository } from '../users/users.repository.js';

/**
 * Finds accounts and stores new passwords for @nestjs/authentication's
 * PasswordResetService.
 *
 * Email delivery is not set up yet (MERGE_PLAN Phase 7). Until it is, the
 * link is written to the server log outside production, so a developer can
 * complete the flow; in production a warning is logged and nothing is sent.
 */
@Injectable()
export class AppPasswordResetHandler extends PasswordResetHandler {
  private readonly logger = new Logger('PasswordReset');
  private readonly isProduction: boolean;

  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
    config: ConfigService,
  ) {
    super();
    this.isProduction = config.get('NODE_ENV') === 'production';
    registry.registerHandler('passwordReset', this);
  }

  async findUser(email: string) {
    const user = await this.users.findByEmail(email);
    if (!user || !user.isActive) return null;
    return { id: user.id, email: user.email, passwordHash: user.passwordHash };
  }

  send(link: PasswordResetLink) {
    if (this.isProduction) {
      this.logger.warn('Password reset requested but no email provider is configured', { userId: link.userId });
      return;
    }
    this.logger.log(`DEV ONLY - password reset link for ${link.email}: ${link.url}`);
  }

  async updatePassword(userId: string, passwordHash: string) {
    await this.users.updatePasswordHash(userId, passwordHash);
  }
}
