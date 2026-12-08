import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApplication } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();
  configureApplication(app);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`Pigmie API running on port ${port}`);
}
bootstrap().catch((error: unknown) => {
  const errorName = error instanceof Error ? error.name : 'UnknownError';
  const rawMessage =
    error instanceof Error ? error.message : 'Unexpected startup error';
  const safeMessage = rawMessage
    .replace(/[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s]+/g, '[REDACTED_URL]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
  console.error(`Application startup failed (${errorName}): ${safeMessage}`);
  // Startup failure remains fatal even if a database pool or timer was created.
  process.exit(1);
});
