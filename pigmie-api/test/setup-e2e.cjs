// Synthetic configuration only. The launcher discards inherited credentials.
process.env.DOTENV_CONFIG_PATH = require('node:path').join(
  __dirname,
  'never-load-operator-environment',
);
process.env.APP_ENV = 'staging';
process.env.NODE_ENV = 'test';
process.env.SUPABASE_URL = 'http://127.0.0.1:1';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-e2e-service';
process.env.PII_ENCRYPTION_KEY = '1'.repeat(64);
process.env.RUNTIME_DATABASE_URL =
  'postgresql://synthetic:dummy-e2e-fixture@127.0.0.1:1/synthetic';
process.env.CORS_ORIGIN = 'https://e2e.example.test';
process.env.PROVISIONING_AUTO_CLEANUP = 'false';
