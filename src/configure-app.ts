import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

/** Everything main.ts sets on the app, shared with the e2e tests so they run the same app. */
export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService);
  const express = app as NestExpressApplication;

  express.set('trust proxy', 1);
  express.useBodyParser('json', { limit: config.getOrThrow<string>('SYNC_BODY_LIMIT') });
  // The password reset page posts a plain HTML form.
  express.useBodyParser('urlencoded', { extended: false, limit: '10kb' });
  app.use(helmet());
  // The mobile app sends no Origin; only listed web origins (dashboards) may call from a browser.
  app.enableCors({ origin: config.get<string[]>('CORS_ORIGINS') ?? [], credentials: false });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  return app;
}

export function setupOpenApi(app: INestApplication) {
  const document = () =>
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('MotivAid API')
        .setDescription('Authentication, offline sync and training content for the MotivAid mobile app')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
  SwaggerModule.setup('docs', app, document);
}
