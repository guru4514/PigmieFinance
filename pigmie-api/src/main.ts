import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApplication } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  configureApplication(app);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`Pigmie API running on port ${port}`);
}
bootstrap().catch(() => {
  console.error('Application startup failed; diagnostics suppressed.');
  // Startup failure remains fatal even if a database pool or timer was created.
  process.exit(1);
});
