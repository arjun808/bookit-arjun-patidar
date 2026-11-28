import {
  type ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { AppException } from './app.exception';

function createMockHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
  });

  it('passes through AppException with its status and error body', () => {
    const { host, status, json } = createMockHost();
    const exception = new AppException(
      HttpStatus.CONFLICT,
      'SLOT_TAKEN',
      'This slot is already booked.',
    );

    filter.catch(exception, host);

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      error: { code: 'SLOT_TAKEN', message: 'This slot is already booked.' },
    });
  });

  it('formats ValidationPipe array messages as VALIDATION_ERROR with details', () => {
    const { host, status, json } = createMockHost();
    const exception = new BadRequestException([
      'timezone must be a valid IANA timezone, e.g. Asia/Kolkata',
    ]);

    filter.catch(exception, host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: ['timezone must be a valid IANA timezone, e.g. Asia/Kolkata'],
      },
    });
  });

  it('maps NotFoundException, BadRequestException, ConflictException, and other 4xx statuses', () => {
    const cases: Array<[Error, number, string, string]> = [
      [
        new NotFoundException('Cannot GET /nope'),
        404,
        'NOT_FOUND',
        'Cannot GET /nope',
      ],
      [
        new BadRequestException('Validation failed (uuid is expected)'),
        400,
        'BAD_REQUEST',
        'Validation failed (uuid is expected)',
      ],
      [
        new ConflictException('Already exists'),
        409,
        'CONFLICT',
        'Already exists',
      ],
      [
        new ForbiddenException('Forbidden resource'),
        403,
        'CLIENT_ERROR',
        'Forbidden resource',
      ],
    ];

    for (const [
      exception,
      expectedStatus,
      expectedCode,
      expectedMessage,
    ] of cases) {
      const { host, status, json } = createMockHost();
      filter.catch(exception, host);

      expect(status).toHaveBeenCalledWith(expectedStatus);
      expect(json).toHaveBeenCalledWith({
        error: { code: expectedCode, message: expectedMessage },
      });
    }
  });

  it('maps Express body-parser SyntaxError to 400 BAD_REQUEST', () => {
    const { host, status, json } = createMockHost();
    const syntaxError = Object.assign(
      new SyntaxError('Unexpected token b in JSON at position 1'),
      { statusCode: 400, expose: true },
    );

    filter.catch(syntaxError, host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'BAD_REQUEST',
        message: 'Unexpected token b in JSON at position 1',
      },
    });
  });

  it('logs unknown errors and returns 500 INTERNAL_ERROR without leaking details', () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { host, status, json } = createMockHost();

    filter.catch(new Error('secret database password'), host);

    expect(loggerSpy).toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
    });
    loggerSpy.mockRestore();
  });
});
