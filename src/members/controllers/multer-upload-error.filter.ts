import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  PayloadTooLargeException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import * as multer from 'multer';

const MULTER_ERROR = multer.MulterError;

const BAD_REQUEST_MESSAGES: Readonly<Record<string, string>> = {
  LIMIT_PART_COUNT: 'Too many parts',
  LIMIT_FILE_COUNT: 'Too many files',
  LIMIT_FIELD_KEY: 'Field name too long',
  LIMIT_FIELD_VALUE: 'Field value too long',
  LIMIT_FIELD_COUNT: 'Too many fields',
  LIMIT_UNEXPECTED_FILE: 'Unexpected field',
  MISSING_FIELD_NAME: 'Field name missing',
};

const PAYLOAD_TOO_LARGE_MESSAGES: Readonly<Record<string, string>> = {
  LIMIT_FILE_SIZE: 'File too large',
};

/**
 * Translate only the Multer parser error codes that NestJS already establishes
 * as client errors. Recognize the stable `MulterError.code`, not the message:
 * multer 2.5 changed `LIMIT_UNEXPECTED_FILE`'s text, which Nest 10's message
 * switch no longer recognizes. Unknown Multer errors and non-Multer errors are
 * left unmapped so they retain their normal server-error behaviour.
 */
export function translateMulterError(
  exception: unknown,
): BadRequestException | PayloadTooLargeException | null {
  if (!(exception instanceof MULTER_ERROR)) return null;
  const code = (exception as { code?: unknown }).code;
  if (typeof code !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(PAYLOAD_TOO_LARGE_MESSAGES, code)) {
    return new PayloadTooLargeException(PAYLOAD_TOO_LARGE_MESSAGES[code]);
  }
  if (Object.prototype.hasOwnProperty.call(BAD_REQUEST_MESSAGES, code)) {
    return new BadRequestException(BAD_REQUEST_MESSAGES[code]);
  }
  return null;
}

/**
 * Applies the established Nest upload error contract to the Documents upload
 * route after multer 2.5 changed one error message. It catches only MulterError;
 * all other exceptions continue to the global exception filter unchanged.
 */
@Catch(MULTER_ERROR)
export class MulterUploadErrorFilter extends BaseExceptionFilter {
  catch(exception: multer.MulterError, host: ArgumentsHost): void {
    super.catch(translateMulterError(exception) ?? exception, host);
  }
}
