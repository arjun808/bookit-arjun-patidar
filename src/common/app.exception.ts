import { HttpException } from '@nestjs/common';

export class AppException extends HttpException {
  constructor(status: number, code: string, message: string) {
    super({ error: { code, message } }, status);
  }
}
