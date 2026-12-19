import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { HttpExceptionFilter } from './http-exception.filter';

function handle(error: unknown) {
  const json = jest.fn<void, [unknown]>();
  const status = jest
    .fn<{ json: typeof json }, [number]>()
    .mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(error, host);
  return {
    status: status.mock.calls[0][0],
    body: json.mock.calls[0][0],
  };
}
function databaseError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('DUMMY_INTERNAL_DIAGNOSTIC', {
    code,
    clientVersion: 'test',
    meta: { target: ['DUMMY_PRIVATE_METADATA'] },
  });
}
describe('HTTP exception confidentiality', () => {
  let errorLog: jest.SpyInstance;
  let warningLog: jest.SpyInstance;
  beforeEach(() => {
    errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    warningLog = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());
  it.each([
    new Error('DUMMY_INTERNAL_DIAGNOSTIC'),
    new ServiceUnavailableException({
      message: 'DUMMY_INTERNAL_DIAGNOSTIC',
      credential: 'DUMMY_PRIVATE_METADATA',
    }),
    databaseError('P2010'),
  ])('hides internal exception messages and details', (error) => {
    const result = handle(error);
    expect(result.status).toBeGreaterThanOrEqual(500);
    expect(JSON.stringify(result)).not.toContain('DUMMY_');
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('DUMMY_');
  });
  it('preserves validation arrays and removes arbitrary details', () => {
    const message = ['amount must be positive', 'loanId must be a UUID'];
    expect(
      handle(
        new BadRequestException({ message, extra: 'DUMMY_PRIVATE_METADATA' }),
      ),
    ).toEqual({
      status: 400,
      body: { error: { code: 'VALIDATION_ERROR', message } },
    });
    expect(JSON.stringify(warningLog.mock.calls)).not.toContain('amount');
  });
  it('preserves authentication denial', () => {
    expect(handle(new UnauthorizedException('Session expired'))).toEqual({
      status: 401,
      body: { error: { code: 'UNAUTHORIZED', message: 'Session expired' } },
    });
  });
  it.each([
    ['P2002', 409],
    ['P2025', 404],
    ['P2003', 400],
    ['P2000', 400],
    ['P2023', 400],
    ['P2034', 409],
  ])('maps %s without disclosing driver metadata', (code, status) => {
    const result = handle(databaseError(code));
    expect(result.status).toBe(status);
    expect(JSON.stringify(result)).not.toContain('DUMMY_');
    expect(JSON.stringify(warningLog.mock.calls)).not.toContain('DUMMY_');
  });
  it('preserves structured uppercase error codes such as MFA_REQUIRED without leaking extra fields', () => {
    const result = handle(
      new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Verify your authenticator before accessing staff operations',
        extra: 'DUMMY_PRIVATE_METADATA',
      }),
    );
    expect(result).toEqual({
      status: 403,
      body: {
        error: {
          code: 'MFA_REQUIRED',
          message:
            'Verify your authenticator before accessing staff operations',
        },
      },
    });
  });
  it('ignores malformed or non-standard error codes on HttpException', () => {
    const result = handle(
      new ForbiddenException({
        code: 'invalid-lower-code',
        message: 'Denied',
      }),
    );
    expect(result).toEqual({
      status: 403,
      body: {
        error: {
          code: 'FORBIDDEN',
          message: 'Denied',
        },
      },
    });
  });
  it('maps PrismaClientValidationError to 400 VALIDATION_ERROR without leaking schema diagnostics', () => {
    const validationError = new Prisma.PrismaClientValidationError(
      'DUMMY_INTERNAL_PRISMA_VALIDATION_DIAGNOSTIC',
      { clientVersion: 'test' },
    );
    const result = handle(validationError);
    expect(result).toEqual({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request data.',
        },
      },
    });
    expect(JSON.stringify(result)).not.toContain('DUMMY_');
    expect(JSON.stringify(warningLog.mock.calls)).not.toContain('DUMMY_');
  });
  it.each([
    new Prisma.PrismaClientKnownRequestError('DUMMY_INTERNAL_DIAGNOSTIC', {
      code: 'P2039',
      clientVersion: 'test',
      meta: {
        driverAdapterError: {
          cause: { originalCode: '23514', message: 'DUMMY_PRIVATE_METADATA' },
        },
      },
    }),
    new Prisma.PrismaClientKnownRequestError('DUMMY_INTERNAL_DIAGNOSTIC', {
      code: 'P2010',
      clientVersion: 'test',
      meta: {
        driverAdapterError: {
          cause: { code: '23514', message: 'DUMMY_PRIVATE_METADATA' },
        },
      },
    }),
    new Prisma.PrismaClientKnownRequestError('DUMMY_INTERNAL_DIAGNOSTIC', {
      code: 'P2004',
      clientVersion: 'test',
      meta: { target: ['DUMMY_PRIVATE_METADATA'] },
    }),
    Object.assign(new Error('DUMMY_INTERNAL_DIAGNOSTIC'), { code: '23514' }),
  ])(
    'maps PostgreSQL 23514 check constraint errors to 400 VALIDATION_ERROR without leaking details',
    (error) => {
      const result = handle(error);
      expect(result).toEqual({
        status: 400,
        body: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid record data or constraint violation.',
          },
        },
      });
      expect(JSON.stringify(result)).not.toContain('DUMMY_');
      expect(JSON.stringify(warningLog.mock.calls)).not.toContain('DUMMY_');
    },
  );
  it('omits malformed exception response values', () => {
    expect(
      JSON.stringify(
        handle(
          new HttpException(
            { message: { private: 'DUMMY_PRIVATE_METADATA' } },
            400,
          ),
        ),
      ),
    ).not.toContain('DUMMY_');
  });
  it.each([
    ['P1001', databaseError('P1001'), 'P1001'],
    ['P1002', databaseError('P1002'), 'P1002'],
    ['P1008', databaseError('P1008'), 'P1008'],
    ['P1017', databaseError('P1017'), 'P1017'],
    ['P2024', databaseError('P2024'), 'P2024'],
    ['P2028', databaseError('P2028'), 'P2028'],
    [
      'PrismaClientInitializationError',
      new Prisma.PrismaClientInitializationError(
        'DUMMY_INTERNAL_DIAGNOSTIC',
        'test',
        'P1001',
      ),
      'P1001',
    ],
    [
      'ConnectionClosed adapter error',
      new Prisma.PrismaClientKnownRequestError('DUMMY_INTERNAL_DIAGNOSTIC', {
        code: 'P2010',
        clientVersion: 'test',
        meta: {
          driverAdapterError: {
            cause: { kind: 'ConnectionClosed', message: 'DUMMY_PRIVATE' },
          },
        },
      }),
      'P2010_ConnectionClosed',
    ],
  ])(
    'maps transient database error %s to 503 SERVICE_UNAVAILABLE and logs only safe code',
    (_label, error, expectedCode) => {
      const result = handle(error);
      expect(result).toEqual({
        status: 503,
        body: {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Service temporarily unavailable. Please try again.',
          },
        },
      });
      expect(JSON.stringify(result)).not.toContain('DUMMY_');
      expect(errorLog).toHaveBeenCalledWith(
        `Request failed (503, code=${expectedCode})`,
      );
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain('DUMMY_');
    },
  );
  it('logs a safe error code token on unhandled 500s without leaking messages', () => {
    const error = new TypeError('DUMMY_SECRET_MESSAGE');
    const result = handle(error);
    expect(result.status).toBe(500);
    expect(JSON.stringify(result)).not.toContain('DUMMY_');
    expect(errorLog).toHaveBeenCalledWith(
      'Request failed (500, code=TypeError)',
    );
  });
});
