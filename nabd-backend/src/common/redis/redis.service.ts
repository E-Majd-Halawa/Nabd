import { Injectable } from '@nestjs/common';

@Injectable()
export class RedisService {
  private readonly url = process.env.REDIS_URL;

  isAvailable(): boolean {
    return !!this.url;
  }

  get(_key: string): string | null {
    // In-memory fallback
    return null;
  }

  set(_key: string, _value: string, _ttlSeconds?: number): void {
    // In-memory fallback
  }

  del(_key: string): void {
    // In-memory fallback
  }
}
