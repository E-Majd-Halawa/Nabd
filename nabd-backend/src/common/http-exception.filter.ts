import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import { Logger } from '@nestjs/common';
import { ERROR_CATALOG, isKnownCode } from './errors';

interface ValidationErr {
  property?: string;
  constraints?: Record<string, string>;
}

interface ErrorLike {
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
  message?: unknown;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const r = req as Request & { id?: string; requestId?: string };
    const requestId = r.id || r.requestId || (res.getHeader('X-Request-Id') as string) || undefined;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'internal_error';
    let message: string | undefined;
    let details: unknown;
    let current: unknown;
    let okFalse = false;
    let errorField: string | undefined;

    // Normalize non-HttpException thrown errors that carry a status (e.g. body-parser)
    const ex: ErrorLike = typeof exception === 'object' && exception !== null ? exception : {};
    const isHttp = exception instanceof HttpException;
    if (isHttp) {
      status = exception.getStatus();
    } else if (typeof ex.status === 'number') {
      status = ex.status;
    } else if (typeof ex.statusCode === 'number') {
      status = ex.statusCode;
    }

    // body-parser type detection
    if (ex.type === 'entity.too.large') {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
    }
    if (ex.type === 'entity.parse.failed') {
      status = HttpStatus.BAD_REQUEST;
    }

    const resp: unknown = isHttp ? exception.getResponse() : ex;

    if (typeof resp === 'string') {
      if (/^[a-z][a-z0-9_]*$/.test(resp)) {
        code = resp;
      } else {
        message = resp;
      }
    } else if (resp && typeof resp === 'object') {
      const r = resp as Record<string, unknown>;
      if (typeof r.code === 'string') code = r.code;
      else if (typeof r.message === 'string' && /^[a-z][a-z0-9_]*$/.test(r.message)) {
        code = r.message;
      } else if (typeof r.error === 'string' && r.ok === false) {
        // public booking: error holds the code
        // keep default; handle below
      }
      if (typeof r.message === 'string') message = r.message;
      if (r.details !== undefined) details = r.details;
      if (r.errors) {
        const errs = r.errors as ValidationErr[];
        details = errs.map((e) => ({
          field: e.property,
          constraints: e.constraints ? Object.values(e.constraints) : [],
        }));
        code = 'validation_failed';
        status = HttpStatus.BAD_REQUEST;
      }
      if (r.ok === false) {
        okFalse = true;
        if (typeof r.error === 'string') {
          errorField = r.error;
          code = r.error;
        }
      }
      if (r.current !== undefined) {
        current = r.current;
        const d = details && typeof details === 'object' && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
        d.current = r.current;
        details = Array.isArray(details) ? details : d;
      }
    }

    // status-based code mapping
    if (status === HttpStatus.TOO_MANY_REQUESTS) code = 'rate_limited';
    if (status === HttpStatus.PAYLOAD_TOO_LARGE) code = 'payload_too_large';
    if (status === HttpStatus.BAD_REQUEST && code === 'internal_error') {
      // malformed json if parse failure detected
      const msgStr =
        typeof ex.message === 'string'
          ? ex.message
          : resp !== null && typeof resp === 'object' && 'message' in resp && typeof resp.message === 'string'
            ? resp.message
            : '';
      if (/json|parse|unexpected token/i.test(msgStr) || ex.type === 'entity.parse.failed') {
        code = 'malformed_json';
      }
    }

    // If the exception used the code as its message (e.g. UnauthorizedException('refresh_invalid')),
    // replace it with the catalog's user-displayable Arabic text.
    if (message && message === code && isKnownCode(code)) {
      message = ERROR_CATALOG[code].message_ar;
    }

    // message from catalog if not provided
    if (!message) {
      if (isKnownCode(code)) message = ERROR_CATALOG[code].message_ar;
      else message = ERROR_CATALOG.internal_error.message_ar;
    }

    // for non-HttpException unknown errors -> internal_error 500
    if (
      !isHttp &&
      !(typeof ex.status === 'number') &&
      !(typeof ex.statusCode === 'number') &&
      ex.type !== 'entity.too.large' &&
      ex.type !== 'entity.parse.failed'
    ) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      code = 'internal_error';
      message = ERROR_CATALOG.internal_error.message_ar;
    }

    const body: Record<string, unknown> = {
      statusCode: status,
      code,
      message,
    };
    if (details !== undefined) body.details = details;
    if (requestId) body.requestId = requestId;
    if (okFalse) {
      body.ok = false;
      if (errorField) body.error = errorField;
    }
    if (current !== undefined) {
      body.current = current;
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `[${requestId}] ${exception instanceof Error ? exception.message : String(exception)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    res.status(status).json(body);
  }
}
