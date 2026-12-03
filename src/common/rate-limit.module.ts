import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

/**
 * Imported after AuthenticationModule: global guards run in module order, so
 * request.user is set by then and signed-in users get their own budget.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [{ ttl: 60_000, limit: config.getOrThrow<number>('THROTTLE_LIMIT') }],
        getTracker: (req: { user?: { id: string }; ip?: string }) => (req.user ? `user:${req.user.id}` : `ip:${req.ip}`),
      }),
    }),
  ],
  providers: [ThrottlerGuard, { provide: APP_GUARD, useExisting: ThrottlerGuard }],
})
export class RateLimitModule {}
