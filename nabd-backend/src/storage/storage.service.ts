import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class StorageService {
  private readonly dir = process.env.STORAGE_DIR || './storage';

  async put(stream: NodeJS.ReadableStream, _meta: { mime: string; size: number }): Promise<{ key: string; sha256: string }> {
    const key = crypto.randomUUID();
    const filePath = path.join(this.dir, key);
    await fs.promises.mkdir(this.dir, { recursive: true });
    const hash = crypto.createHash('sha256');
    const ws = fs.createWriteStream(filePath);
    return new Promise((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => hash.update(chunk));
      stream.pipe(ws);
      ws.on('finish', () => resolve({ key, sha256: hash.digest('hex') }));
      ws.on('error', reject);
      stream.on('error', reject);
    });
  }

  getStream(key: string): NodeJS.ReadableStream {
    // Prevent path traversal
    if (key.includes('..') || key.includes('/') || key.includes('\\') || key.includes('\0')) {
      throw new Error('Invalid key');
    }
    const filePath = path.join(this.dir, key);
    return fs.createReadStream(filePath);
  }

  async delete(key: string): Promise<void> {
    if (key.includes('..') || key.includes('/') || key.includes('\\') || key.includes('\0')) return;
    const filePath = path.join(this.dir, key);
    try {
      await fs.promises.unlink(filePath);
    } catch {
      /* ignore */
    }
  }
}
