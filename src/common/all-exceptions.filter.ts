import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

interface HttpErrorLike {
  statusCode: number;
  message: string;
  expose?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAppErrorBody(body: unknown): body is ErrorResponseBody {
  if (!isRecord(body) || !isRecord(body.error)) {
    return false;
  }
  return (
    typeof body.error.code === 'string' &&
    typeof body.error.message === 'string'
  );
}

function isClientHttpError(exception: unknown): exception is HttpErrorLike {
  if (!isRecord(exception)) {
    return false;
  }
  return (
    typeof exception.statusCode === 'number' &&
    exception.statusCode >= 400 &&
    exception.statusCode < 500 &&
    typeof exception.message === 'string' &&
    exception.expose !== false
  );
}

function mapStatusToCode(status: number): string {
  if (status === Number(HttpStatus.BAD_REQUEST)) {
    return 'BAD_REQUEST';
  }
  if (status === Number(HttpStatus.NOT_FOUND)) {
    return 'NOT_FOUND';
  }
  if (status === Number(HttpStatus.CONFLICT)) {
    return 'CONFLICT';
  }
  if (status >= 400 && status < 500) {
    return 'CLIENT_ERROR';
  }
  return 'INTERNAL_ERROR';
}

function formatHttpException(
  exception: HttpException,
  status: number,
): ErrorResponseBody {
  const body = exception.getResponse();

  if (isAppErrorBody(body)) {
    return body;
  }

  if (isRecord(body) && Array.isArray(body.message)) {
    const details = body.message.map((item) => String(item));
    return {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details,
      },
    };
  }

  let message = exception.message;
  if (typeof body === 'string') {
    message = body;
  } else if (isRecord(body) && typeof body.message === 'string') {
    message = body.message;
  }

  return {
    error: {
      code: mapStatusToCode(status),
      message,
    },
  };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      response.status(status).json(formatHttpException(exception, status));
      return;
    }

    // Express body-parser throws an http-errors SyntaxError (statusCode 400) for malformed JSON.
    if (isClientHttpError(exception)) {
      response.status(exception.statusCode).json({
        error: {
          code: mapStatusToCode(exception.statusCode),
          message: exception.message,
        },
      });
      return;
    }

    if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    } else {
      this.logger.error('Unhandled non-Error exception', String(exception));
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong.',
      },
    });
  }
}
