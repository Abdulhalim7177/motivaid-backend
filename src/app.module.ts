import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule, type Duration } from '@nestjs/authentication';
import { MailModule } from '@nestjs/mail';
import { AuthorizationModule } from '@nestjs/authorization';
import { SupervisorModule } from './supervisor/supervisor.module.js';
import { StorageModule } from '@nestjs/storage';
import { createStorageOptions } from './uploads/storage.config.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { createMailTransport } from './mail/mail.config.js';
import { AuthModule } from './auth/auth.module.js';
import { RateLimitModule } from './common/rate-limit.module.js';
import { envSchema } from './config/env.js';
import { HealthModule } from './health/health.module.js';
import { SyncModule } from './sync/sync.module.js';
import { TrainingModule } from './training/training.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    // Global guard: every route needs a bearer token unless marked @Public().
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        accessToken: {
          key: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
          ttl: config.getOrThrow<Duration>('ACCESS_TOKEN_TTL'),
          issuer: 'motivaid-api',
          audience: 'motivaid-app',
        },
        refreshToken: {
          ttl: config.getOrThrow<Duration>('REFRESH_TOKEN_TTL'),
          absoluteTtl: config.getOrThrow<Duration>('REFRESH_TOKEN_ABSOLUTE_TTL'),
        },
        password: { logN: config.getOrThrow<number>('SCRYPT_LOG_N') },
        passwordReset: { url: config.getOrThrow<string>('PASSWORD_RESET_URL'), ttl: '1h' },
      }),
    }),
    // After authentication (its guard sets request.user). Not global: only routes that
    // declare @UseGuards(AuthorizationGuard) are checked; the rest stay as they were.
    AuthorizationModule.forRoot({ globalGuard: false }),
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        transport: createMailTransport(config),
        from: config.getOrThrow<string>('MAIL_FROM'),
      }),
    }),
    StorageModule.forRootAsync({ inject: [ConfigService], useFactory: createStorageOptions }),
    RateLimitModule, // after AuthenticationModule, so limits are per user
    HealthModule,
    AuthModule,
    UsersModule,
    TrainingModule,
    SyncModule,
    SupervisorModule,
    UploadsModule,
  ],
})
export class AppModule {}
