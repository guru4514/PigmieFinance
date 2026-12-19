import {
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  HttpException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

const STATUS_TO_CODE: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

const TRANSIENT_PRISMA_CODES = new Set([
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'P2024',
  'P2028',
]);

const TRANSIENT_ADAPTER_KINDS = new Set([
  'DatabaseNotReachable',
  'ConnectionClosed',
  'SocketTimeout',
  'TooManyConnections',
]);

const SAFE_DIAGNOSTIC_TOKEN = /^[A-Za-z0-9_]{1,48}$/;

function findAdapterKind(source: unknown): string | undefined {
  if (!source || typeof source !== 'object') return undefined;
  const record = source as Record<string, unknown>;
  if (
    typeof record.kind === 'string' &&
    TRANSIENT_ADAPTER_KINDS.has(record.kind)
  ) {
    return record.kind;
  }
  return (
    findAdapterKind(record.cause) ?? findAdapterKind(record.driverAdapterError)
  );
}

function isTransientDatabaseError(exception: unknown): boolean {
  if (exception instanceof Prisma.PrismaClientInitializationError) {
    return true;
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (TRANSIENT_PRISMA_CODES.has(exception.code)) return true;
    return findAdapterKind(exception.meta) !== undefined;
  }
  if (exception instanceof Error && !(exception instanceof HttpException)) {
    return findAdapterKind(exception) !== undefined;
  }
  return false;
}

function safeDiagnosticCode(exception: unknown): string {
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    const adapterKind = findAdapterKind(exception.meta);
    if (adapterKind) return `${exception.code}_${adapterKind}`;
    if (SAFE_DIAGNOSTIC_TOKEN.test(exception.code)) return exception.code;
  }
  if (exception instanceof Prisma.PrismaClientInitializationError) {
    if (
      typeof exception.errorCode === 'string' &&
      SAFE_DIAGNOSTIC_TOKEN.test(exception.errorCode)
    ) {
      return exception.errorCode;
    }
    return 'PrismaClientInitializationError';
  }
  if (exception instanceof Error) {
    const adapterKind = findAdapterKind(exception);
    if (adapterKind) return adapterKind;
    if (SAFE_DIAGNOSTIC_TOKEN.test(exception.name)) return exception.name;
  }
  return 'UNKNOWN';
}

function hasPostgresCode(source: unknown, targetCode: string): boolean {
  if (!source || typeof source !== 'object') return false;
  const record = source as Record<string, unknown>;
  if (record.code === targetCode || record.originalCode === targetCode) {
    return true;
  }
  if (hasPostgresCode(record.cause, targetCode)) {
    return true;
  }
  return hasPostgresCode(record.driverAdapterError, targetCode);
}

function isCheckConstraintViolation(exception: unknown): boolean {
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === 'P2004' || exception.code === '23514') {
      return true;
    }
    if (
      (exception.code === 'P2039' || exception.code === 'P2010') &&
      hasPostgresCode(exception.meta, '23514')
    ) {
      return true;
    }
    return false;
  }
  if (exception instanceof Error && !(exception instanceof HttpException)) {
    return hasPostgresCode(exception, '23514');
  }
  return false;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<{
      status(code: number): { json(body: unknown): void };
    }>();
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message: string | string[] = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_TO_CODE[status] ?? 'REQUEST_FAILED';
      // Do not return internal details or arbitrary provider response properties.
      if (status < 500) {
        const body: unknown = exception.getResponse();
        if (
          typeof body === 'object' &&
          body !== null &&
          'code' in body &&
          typeof body.code === 'string' &&
          /^[A-Z0-9_]{1,64}$/.test(body.code)
        ) {
          code = body.code;
        }
        const candidate =
          typeof body === 'string'
            ? body
            : typeof body === 'object' && body !== null && 'message' in body
              ? body.message
              : undefined;
        if (
          typeof candidate === 'string' ||
          (Array.isArray(candidate) &&
            candidate.every((value: unknown) => typeof value === 'string'))
        )
          message = candidate;
      }
    } else if (isCheckConstraintViolation(exception)) {
      status = 400;
      code = 'VALIDATION_ERROR';
      message = 'Invalid record data or constraint violation.';
    } else if (isTransientDatabaseError(exception)) {
      status = 503;
      code = 'SERVICE_UNAVAILABLE';
      message = 'Service temporarily unavailable. Please try again.';
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = 409;
        code = 'CONFLICT';
        message = 'A record with these details already exists.';
      } else if (exception.code === 'P2025') {
        status = 404;
        code = 'NOT_FOUND';
        message = 'Record to update/delete not found.';
      } else if (
        exception.code === 'P2003' ||
        exception.code === 'P2000' ||
        exception.code === 'P2023'
      ) {
        status = 400;
        code = 'VALIDATION_ERROR';
        message = 'Invalid record data or related record.';
      } else if (exception.code === 'P2034') {
        status = 409;
        code = 'CONFLICT';
        message = 'A concurrent change prevented this operation. Please retry.';
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = 400;
      code = 'VALIDATION_ERROR';
      message = 'Invalid request data.';
    }

    response.status(status).json({ error: { code, message } });
    if (status >= 500) {
      this.logger.error(
        `Request failed (${status}, code=${safeDiagnosticCode(exception)})`,
      );
    }
    if (status === 400 || status === 409)
      this.logger.warn(`Request rejected (${status})`);
  }
}
