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
 * Message text emitted by multer 2.5.0 for each parser code. Nest 11's
 * `@nestjs/platform-express` FileInterceptor converts a MulterError into a
 * BadRequestException before route-scoped exception filters see it, appending
 * ` - <field>` when the MulterError carries a field. The code is no longer
 * available on that exception, so the adapter's message prefix is used only to
 * recover the stable code and delegate the response mapping to
 * `translateMulterError`. Platform-express 11.2.14 and multer 2.5.0 are pinned
 * by `package-lock.json`; the table is pinned by the companion regression spec.
 */
const ADAPTER_MESSAGE_CODES: Readonly<Record<string, string>> = {
  'Too many parts': 'LIMIT_PART_COUNT',
  'Too many files': 'LIMIT_FILE_COUNT',
  'Field name too long': 'LIMIT_FIELD_KEY',
  'Field value too long': 'LIMIT_FIELD_VALUE',
  'Too many fields': 'LIMIT_FIELD_COUNT',
  'Unexpected file field': 'LIMIT_UNEXPECTED_FILE',
  'Field name missing': 'MISSING_FIELD_NAME',
  'Field name nesting too deep': 'LIMIT_FIELD_NESTING',
  'Field name array index too large': 'LIMIT_FIELD_ARRAY_INDEX',
  'Invalid field name': 'INVALID_FIELD_NAME',
};

function multerCodeFromAdapterMessage(message: string): string | null {
  for (const [adapterMessage, code] of Object.entries(ADAPTER_MESSAGE_CODES)) {
    if (message === adapterMessage || message.startsWith(`${adapterMessage} - `)) {
      return code;
    }
  }
  return null;
}

/**
 * Re-translates a BadRequestException produced by Nest 11's multer adapter.
 * Established codes return the same baseline exceptions as translateMulterError;
 * unrecognized/new multer codes return the original MulterError so they retain
 * the server-error behaviour established by SEC-04. Non-multer exceptions and
 * validation-pipe errors return null and pass through unchanged.
 */
export function translateTransformedMulterException(
  exception: unknown,
): BadRequestException | PayloadTooLargeException | multer.MulterError | null {
  if (!(exception instanceof BadRequestException)) return null;
  const response = exception.getResponse();
  if (!response || typeof response !== 'object') return null;
  const message = (response as { message?: unknown }).message;
  if (typeof message !== 'string') return null;
  const code = multerCodeFromAdapterMessage(message);
  if (!code) return null;
  return (
    translateMulterError(new multer.MulterError(code as never)) ??
    new multer.MulterError(code as never)
  );
}

/**
 * Applies the established Nest upload error contract to the Documents upload
 * route after multer 2.5 and Nest 11 changed how parser errors cross the
 * interceptor boundary. Non-matching exceptions pass through unchanged.
 */
@Catch(MULTER_ERROR, BadRequestException)
export class MulterUploadErrorFilter extends BaseExceptionFilter {
  catch(exception: multer.MulterError | BadRequestException, host: ArgumentsHost): void {
    const translated =
      exception instanceof MULTER_ERROR
        ? translateMulterError(exception) ?? exception
        : translateTransformedMulterException(exception) ?? exception;
    super.catch(translated, host);
  }
}
