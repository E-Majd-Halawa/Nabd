import { Injectable } from '@nestjs/common';

@Injectable()
export class ScanService {
  scan(_buffer: Buffer): { clean: boolean; signature?: string } {
    // Simplified: always clean (no clamd available)
    return { clean: true };
  }
}
