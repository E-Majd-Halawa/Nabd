import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { StorageService } from '../../storage/storage.service';
import { Readable } from 'stream';

const MAGIC: Record<string, number[]> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/webp': [0x52, 0x49, 0x46, 0x46],
};

@Injectable()
export class PhotoService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly storage: StorageService,
  ) {}

  detectMime(buf: Buffer): string | null {
    for (const [mime, magic] of Object.entries(MAGIC)) {
      if (buf.length >= magic.length && magic.every((b, i) => buf[i] === b)) return mime;
    }
    return null;
  }

  async upload(patientId: number, file: Buffer): Promise<{ url: string; fileId: string }> {
    const mime = this.detectMime(file);
    if (!mime) throw new Error('unsupported_media');
    if (file.length > 2 * 1024 * 1024) throw new Error('too_large');
    const { key } = await this.storage.put(Readable.from(file), { mime, size: file.length });
    await this.ds.query(`UPDATE patients SET img_file_id = $1 WHERE id = $2`, [key, patientId]);
    return { url: `/files/${key}`, fileId: key };
  }
}
