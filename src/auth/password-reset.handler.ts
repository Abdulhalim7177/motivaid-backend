import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationRegistry, PasswordResetHandler, type PasswordResetLink } from '@nestjs/authentication';
import { html, MailError, Mailer } from '@nestjs/mail';
import { mailConfigured } from '../mail/mail.config.js';
import { UsersRepository } from '../users/users.repository.js';

/**
 * Finds accounts and stores new passwords for @nestjs/authentication's
 * PasswordResetService.
 *
 * The link is emailed when a provider is configured (SMTP_URL or
 * RESEND_API_KEY). Without one, it is written to the server log outside
 * production, so a developer can complete the flow; in production a warning
 * is logged and nothing is sent. The link itself is never logged in production.
 */
@Injectable()
export class AppPasswordResetHandler extends PasswordResetHandler {
  private readonly logger = new Logger('PasswordReset');
  private readonly isProduction: boolean;
  private readonly canEmail: boolean;

  constructor(
    private readonly users: UsersRepository,
    private readonly mailer: Mailer,
    registry: AuthenticationRegistry,
    config: ConfigService,
  ) {
    super();
    this.isProduction = config.get('NODE_ENV') === 'production';
    this.canEmail = mailConfigured(config);
    registry.registerHandler('passwordReset', this);
  }

  async findUser(email: string) {
    const user = await this.users.findByEmail(email);
    if (!user || !user.isActive) return null;
    return { id: user.id, email: user.email, passwordHash: user.passwordHash };
  }

  async send(link: PasswordResetLink) {
    if (this.canEmail) {
      try {
        await this.mailer.send({
          to: link.email,
          subject: 'Reset your MotivAid password',
          html: html`
            <p>Someone asked to reset the password of your MotivAid account.</p>
            <p><a href="${link.url}">Choose a new password</a></p>
            <p>The link works once and expires at ${link.expiresAt.toUTCString()}.
               If you didn't ask for this, you can ignore this email: your password stays the same.</p>
          `,
        });
      } catch (error) {
        // The request has already been answered (202, same for every address); log without the link.
        this.logger.error('Password reset email failed', {
          userId: link.userId,
          permanent: error instanceof MailError ? error.permanent : undefined,
          error: String(error),
        });
      }
      return;
    }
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
