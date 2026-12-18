import {
  BadRequestException,
  Controller,
  Get,
  INestApplication,
  PayloadTooLargeException,
  UseFilters,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { SentryGlobalFilter } from '@sentry/nestjs/setup';
import * as multer from 'multer';
import { DocumentsController } from './documents.controller';
import {
  MulterUploadErrorFilter,
  translateMulterError,
  translateTransformedMulterException,
} from './multer-upload-error.filter';
import { DocumentsService } from '../services/documents.service';

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';

@Controller('probe-errors')
@UseFilters(MulterUploadErrorFilter)
class ProbeErrorsController {
  @Get('unknown-multer')
  unknownMulter(): never {
    throw new multer.MulterError('LIMIT_FIELD_ARRAY_INDEX' as never);
  }

  @Get('internal')
  internal(): never {
    throw new Error('internal failure');
  }
}

describe('SEC-04 upload parser error compatibility', () => {
  let app: INestApplication;
  let baseUrl: string;
  let upload: jest.Mock;

  const formRequest = async (form: FormData) => {
    const response = await fetch(`${baseUrl}/v1/members/${MEMBER_ID}/documents`, {
      method: 'POST',
      body: form,
    });
    return { status: response.status, body: await response.json() };
  };

  const validForm = () => {
    const form = new FormData();
    form.set('document_type', 'consent_form');
    form.set('file_name', 'fixture.txt');
    form.append('file', new Blob(['upload fixture'], { type: 'text/plain' }), 'fixture.txt');
    return form;
  };

  beforeEach(async () => {
    upload = jest.fn().mockResolvedValue({ id: 'document-1' });
    const moduleRef = await Test.createTestingModule({
      controllers: [DocumentsController, ProbeErrorsController],
      providers: [
        MulterUploadErrorFilter,
        {
          provide: DocumentsService,
          useValue: {
            upload,
            findAll: jest.fn(),
            findOne: jest.fn(),
            softDelete: jest.fn(),
          },
        },
        { provide: APP_FILTER, useClass: SentryGlobalFilter },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('accepts a valid upload and passes the parsed file to the service once', async () => {
    const result = await formRequest(validForm());

    expect(result.status).toBe(201);
    expect(result.body).toEqual({ id: 'document-1' });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith(
      MEMBER_ID,
      expect.objectContaining({
        document_type: 'consent_form',
        file_name: 'fixture.txt',
        mime_type: 'text/plain',
        file_size_bytes: 14,
      }),
      Buffer.from('upload fixture'),
    );
  });

  it('accepts a document at all three route limits', async () => {
    const fileSize = 10_485_760;
    const form = validForm();
    form.set('file', new Blob([new Uint8Array(fileSize)], { type: 'text/plain' }), 'fixture.txt');
    for (let index = 0; index < 8; index++) form.append(`optional_${index}`, 'value');
    // An empty file selector counts as a multipart part without attaching a file.
    for (let index = 0; index < 9; index++) form.append('file', new Blob([]), '');

    const result = await formRequest(form);

    expect(result).toEqual({ status: 201, body: { id: 'document-1' } });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0][1].file_size_bytes).toBe(fileSize);
    expect(upload.mock.calls[0][2]).toHaveLength(fileSize);
  });

  it('rejects a file one byte over 10 MiB before reaching the service', async () => {
    const form = validForm();
    form.set('file', new Blob([new Uint8Array(10_485_761)]), 'fixture.txt');

    const result = await formRequest(form);

    expect(result).toEqual({
      status: 413,
      body: { statusCode: 413, message: 'File too large', error: 'Payload Too Large' },
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('rejects the eleventh non-file field while the total parts are within the cap', async () => {
    const form = validForm();
    for (let index = 0; index < 9; index++) form.append(`optional_${index}`, 'value');

    const result = await formRequest(form);

    expect(result).toEqual({
      status: 400,
      body: { statusCode: 400, message: 'Too many fields', error: 'Bad Request' },
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('rejects the twenty-first part while the non-file fields and attached file are within their caps', async () => {
    const form = validForm();
    for (let index = 0; index < 8; index++) form.append(`optional_${index}`, 'value');
    for (let index = 0; index < 10; index++) form.append('file', new Blob([]), '');

    const result = await formRequest(form);

    expect(result).toEqual({
      status: 400,
      body: { statusCode: 400, message: 'Too many parts', error: 'Bad Request' },
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('maps an unexpected file field to the established 400 envelope without persisting', async () => {
    const form = new FormData();
    form.set('document_type', 'consent_form');
    form.set('file_name', 'fixture.txt');
    form.append('other', new Blob(['other'], { type: 'text/plain' }), 'other.txt');

    const result = await formRequest(form);

    expect(result.status).toBe(400);
    expect(result.body).toEqual({
      message: 'Unexpected field',
      error: 'Bad Request',
      statusCode: 400,
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('maps duplicate file parts to the established 400 envelope without persisting', async () => {
    const form = new FormData();
    form.set('document_type', 'consent_form');
    form.set('file_name', 'fixture.txt');
    form.append('file', new Blob(['first'], { type: 'text/plain' }), 'first.txt');
    form.append('file', new Blob(['second'], { type: 'text/plain' }), 'second.txt');

    const result = await formRequest(form);

    expect(result.status).toBe(400);
    expect(result.body).toEqual({
      message: 'Unexpected field',
      error: 'Bad Request',
      statusCode: 400,
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('preserves the recognized field-size parser mapping and service safety', async () => {
    const form = new FormData();
    form.set('document_type', 'consent_form');
    form.set('file_name', 'fixture.txt');
    form.set('padding', 'P'.repeat(1024 * 1024 + 16));
    form.append('file', new Blob(['upload fixture'], { type: 'text/plain' }), 'fixture.txt');

    const result = await formRequest(form);

    expect(result.status).toBe(400);
    expect(result.body).toEqual({
      message: 'Field value too long',
      error: 'Bad Request',
      statusCode: 400,
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it.each([
    ['LIMIT_PART_COUNT', BadRequestException, 'Too many parts'],
    ['LIMIT_FILE_COUNT', BadRequestException, 'Too many files'],
    ['LIMIT_FIELD_KEY', BadRequestException, 'Field name too long'],
    ['LIMIT_FIELD_VALUE', BadRequestException, 'Field value too long'],
    ['LIMIT_FIELD_COUNT', BadRequestException, 'Too many fields'],
    ['LIMIT_UNEXPECTED_FILE', BadRequestException, 'Unexpected field'],
    ['MISSING_FIELD_NAME', BadRequestException, 'Field name missing'],
    ['LIMIT_FILE_SIZE', PayloadTooLargeException, 'File too large'],
  ])('maps recognized %s by stable code', (code, ExceptionClass, message) => {
    const mapped = translateMulterError(new multer.MulterError(code as never));

    expect(mapped).toBeInstanceOf(ExceptionClass);
    expect(mapped?.getResponse()).toMatchObject({ message });
  });

  it.each([
    'LIMIT_FIELD_NESTING',
    'LIMIT_FIELD_ARRAY_INDEX',
    'STREAM_DESTROYED',
    'INVALID_FIELD_NAME',
    'UNKNOWN_FUTURE_CODE',
  ])('does not broadly convert unknown Multer code %s', (code) => {
    expect(translateMulterError(new multer.MulterError(code as never))).toBeNull();
  });

  it.each([
    ['Too many parts', 'Too many parts'],
    ['Too many parts - file', 'Too many parts'],
    ['Too many files', 'Too many files'],
    ['Field name too long', 'Field name too long'],
    ['Field value too long', 'Field value too long'],
    ['Field value too long - padding', 'Field value too long'],
    ['Too many fields', 'Too many fields'],
    ['Unexpected file field', 'Unexpected field'],
    ['Unexpected file field - other', 'Unexpected field'],
    ['Field name missing', 'Field name missing'],
  ])('re-translates Nest 11 adapter message %s to %s', (adapterMessage, expected) => {
    const mapped = translateTransformedMulterException(new BadRequestException(adapterMessage));

    expect(mapped).toBeInstanceOf(BadRequestException);
    expect((mapped as BadRequestException).getResponse()).toMatchObject({ message: expected });
  });

  it.each([
    'Field name nesting too deep',
    'Field name nesting too deep - a',
    'Field name array index too large',
    'Field name array index too large - a',
    'Invalid field name',
    'Invalid field name - a',
  ])('restores unmapped new multer code message %s to a server error', (adapterMessage) => {
    expect(translateTransformedMulterException(new BadRequestException(adapterMessage))).toBeInstanceOf(
      multer.MulterError,
    );
  });

  it('leaves non-multer BadRequest messages unchanged', () => {
    const original = new BadRequestException('document_type must be one of the following values');
    expect(translateTransformedMulterException(original)).toBeNull();
    expect(
      translateTransformedMulterException(new BadRequestException(['document_type must be valid'])),
    ).toBeNull();
  });

  it('leaves non-Multer internal errors unmapped and returns 500', async () => {
    expect(translateMulterError(new Error('internal failure'))).toBeNull();
    const response = await fetch(`${baseUrl}/probe-errors/internal`);
    expect(response.status).toBe(500);
  });

  it('leaves unknown MulterError codes as server errors, not 400', async () => {
    const response = await fetch(`${baseUrl}/probe-errors/unknown-multer`);
    expect(response.status).toBe(500);
    expect(response.status).not.toBe(400);
  });

  it('recovers and serves a valid upload after rejected and failed requests', async () => {
    const rejectedForm = new FormData();
    rejectedForm.set('document_type', 'consent_form');
    rejectedForm.set('file_name', 'fixture.txt');
    rejectedForm.append('other', new Blob(['other'], { type: 'text/plain' }), 'other.txt');
    const rejected = await formRequest(rejectedForm);
    expect(rejected.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();

    upload.mockRejectedValueOnce(new Error('storage unavailable'));
    const failed = await formRequest(validForm());
    expect(failed.status).toBe(500);
    expect(upload).toHaveBeenCalledTimes(1);

    const recovered = await formRequest(validForm());
    expect(recovered.status).toBe(201);
    expect(recovered.body).toEqual({ id: 'document-1' });
    expect(upload).toHaveBeenCalledTimes(2);
  });
});
