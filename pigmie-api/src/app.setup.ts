import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { noStoreMiddleware } from './common/middleware/no-store.middleware';

function resolveTrustProxy(raw: string | undefined): number | boolean | string {
  if (!raw || raw.trim() === '') return 1;
  const trimmed = raw.trim();
  if (trimmed === 'false') return false;
  // Never allow unbounded `trust proxy: true` because it lets clients spoof X-Forwarded-For.
  if (trimmed === 'true') return 1;
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  return trimmed;
}

/** Shared production HTTP configuration, also exercised by the full-module tests. */
export function configureApplication(app: INestApplication): void {
  const httpAdapter = app.getHttpAdapter?.();
  const instance = httpAdapter?.getInstance?.() as
    { set?: (setting: string, val: unknown) => void } | undefined;
  instance?.set?.('trust proxy', resolveTrustProxy(process.env.TRUST_PROXY));
  app.use(helmet());
  app.use(noStoreMiddleware);
  app.enableCors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.setGlobalPrefix('api/v1');
}
