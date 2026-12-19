import { validate } from './env.validation';

const base = {
  RUNTIME_DATABASE_URL: 'REPLACE_WITH_RUNTIME_DATABASE_URL',
  SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_dummy_placeholder',
  PII_ENCRYPTION_KEY: '1'.repeat(64),
  NODE_ENV: 'production',
};

describe('Production web origin configuration', () => {
  it.each([
    undefined,
    '*',
    'https://*.example.test',
    'http://finance.example.test',
    'https://finance.example.test/path',
    'https://finance.example.test/',
    'https://finance.example.test?query=1',
    'https://dummy:dummy@finance.example.test',
    'https://localhost',
    'https://127.0.0.1',
    'https://[::1]',
  ])('rejects unsafe production origin %s', (origin) => {
    expect(() => validate({ ...base, CORS_ORIGIN: origin })).toThrow(
      'Production requires an explicit HTTPS web origin',
    );
  });
  it('accepts an explicit HTTPS origin', () => {
    expect(
      validate({ ...base, CORS_ORIGIN: 'https://finance.example.test' })
        .CORS_ORIGIN,
    ).toBe('https://finance.example.test');
  });
  it('preserves isolated local staging and development', () => {
    expect(() =>
      validate({
        ...base,
        APP_ENV: 'staging',
        CORS_ORIGIN: 'http://localhost:5174',
      }),
    ).not.toThrow();
    expect(() => validate({ ...base, NODE_ENV: 'development' })).not.toThrow();
  });
  it('omits private configuration details from validation errors', () => {
    expect(() =>
      validate({ ...base, SUPABASE_SERVICE_ROLE_KEY: '', CORS_ORIGIN: '*' }),
    ).toThrow('Application configuration is incomplete or invalid');
  });
});
