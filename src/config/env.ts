import { z } from 'zod';

/** Environment variables, validated at startup: a missing or bad value stops the app at boot. */
const duration = z.string().regex(/^\d+(ms|s|m|h|d)$/, 'Use a duration like 15m, 30d');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  // HS256 needs at least 32 bytes; @nestjs/authentication refuses shorter keys.
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 bytes (openssl rand -base64 48)'),
  ACCESS_TOKEN_TTL: duration.default('15m'),
  REFRESH_TOKEN_TTL: duration.default('30d'),
  REFRESH_TOKEN_ABSOLUTE_TTL: duration.default('90d'),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  // The page reset emails link to; this API serves it at /reset-password.
  PASSWORD_RESET_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000/reset-password'),
  // Email (password reset). Set one of SMTP_URL (smtp://user:pass@host:587, or smtps:// on 465)
  // or RESEND_API_KEY; with neither, no email is sent (development logs the link instead).
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  MAIL_FROM: z.string().min(3).default('MotivAid <no-reply@motivaid.local>'),
  // Where blood-loss photos are stored. `local` (a folder, development only) or `s3`
  // (AWS S3 or an S3-compatible bucket such as AWS Lightsail object storage; credentials
  // come from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY).
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_ROOT: z.string().default('.storage'),
  S3_BUCKET: z.string().min(3).optional(),
  S3_REGION: z.string().min(1).optional(),
  S3_ENDPOINT: z.url().optional(),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(300),
  SYNC_BODY_LIMIT: z.string().default('5mb'),
  // scrypt log2(N): 14 = 16 MiB (fits 512 MB VPS without swap thrashing), 17 = 128 MiB.
  SCRYPT_LOG_N: z.coerce.number().int().min(10).max(20).default(14),
});

export type Env = z.infer<typeof envSchema>;

