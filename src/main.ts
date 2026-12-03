import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp, setupOpenApi } from './configure-app.js';

const production = process.env.NODE_ENV === 'production';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bodyParser: false, // configureApp sets the JSON limit
  logger: new ConsoleLogger({
    json: production,
    logLevels: production ? ['log', 'warn', 'error', 'fatal'] : ['log', 'warn', 'error', 'fatal', 'debug'],
    redact: ['password', 'authorization', 'refresh_token', 'access_token', 'token'],
  }),
});
configureApp(app);
if (!production) setupOpenApi(app);

const server = app.getHttpServer();
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
