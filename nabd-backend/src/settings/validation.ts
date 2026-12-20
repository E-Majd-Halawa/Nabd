import { HttpException, HttpStatus } from '@nestjs/common';

/** Validate an image data URL (png/jpeg/webp), max 512KB, base64 integrity. */
export function validateImageDataUrl(value: unknown, errorCode = 'invalid_logo'): void {
  if (value === null || value === undefined || value === '') return;
  if (typeof value !== 'string') {
    throw new HttpException({ code: errorCode }, HttpStatus.BAD_REQUEST);
  }
  const m = value.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
  if (!m) {
    throw new HttpException({ code: errorCode }, HttpStatus.BAD_REQUEST);
  }
  let buf: Buffer;
  try {
    buf = Buffer.from(m[2], 'base64');
  } catch {
    throw new HttpException({ code: errorCode }, HttpStatus.BAD_REQUEST);
  }
  if (buf.length === 0 || buf.toString('base64').replace(/=+$/, '') !== m[2].replace(/=+$/, '')) {
    throw new HttpException({ code: errorCode }, HttpStatus.BAD_REQUEST);
  }
  if (buf.length > 512 * 1024) {
    throw new HttpException({ code: errorCode }, HttpStatus.BAD_REQUEST);
  }
}
