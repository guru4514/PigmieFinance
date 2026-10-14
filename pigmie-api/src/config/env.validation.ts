import { z } from 'zod';

const envSchema = z.object({
  RUNTIME_DATABASE_URL: z.string().min(1),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  PII_ENCRYPTION_KEY: z
    .string()
    .length(64)
    .regex(/^[a-fA-F0-9]+$/),
  CORS_ORIGIN: z.string().default('*'),
  PORT: z.coerce.number().default(3000),
});

export function validate(config: Record<string, unknown>) {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success)
    throw new Error('Application configuration is incomplete or invalid');
  if (config.NODE_ENV === 'production' && config.APP_ENV !== 'staging') {
    try {
      const origin = new URL(parsed.data.CORS_ORIGIN);
      if (
        origin.protocol !== 'https:' ||
        origin.origin !== parsed.data.CORS_ORIGIN ||
        origin.username ||
        origin.password ||
        origin.hostname.includes('*') ||
        ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)
      )
        throw new Error();
    } catch {
      throw new Error('Production requires an explicit HTTPS web origin');
    }
  }
  return parsed.data;
}
