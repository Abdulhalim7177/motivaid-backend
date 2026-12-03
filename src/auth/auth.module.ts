import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { AppPasswordResetHandler } from './password-reset.handler.js';
import { PrismaAuthStore } from './prisma-auth.store.js';
import { ResetPasswordPageController } from './reset-password-page.controller.js';

/** Routes and providers on top of AuthenticationModule (configured once, in AppModule). */
@Module({
  imports: [PrismaModule, UsersModule, AuditModule],
  controllers: [AuthController, ResetPasswordPageController],
  providers: [PrismaAuthStore, JwtAuth, AppPasswordResetHandler, CredentialsService],
})
export class AuthModule {}
