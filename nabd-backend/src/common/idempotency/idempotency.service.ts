import { Injectable, BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { createHash } from 'crypto';

const KEY_RE = /^[A-Za-z0-9_-]{8,80}$/;
const TTL_MS = 24 * 60 * 60 * 1000;

interface StoredRow {
  id: number;
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
}

/**
 * Idempotency foundation (step 20). Must be called with the EntityManager of the
 * operation's transaction: the key row, the operation and its stored response
 * commit atomically.
 */
@Injectable()
export class IdempotencyService {
  validateKey(key: string | undefined): string {
    if (!key || !KEY_RE.test(key)) throw new BadRequestException({ code: 'bad_idempotency_key' });
    return key;
  }

  async run(
    manager: EntityManager,
    params: { key: string; endpoint: string; userId: number; payload: unknown },
    fn: () => Promise<{ status: number; body: unknown }>,
  ): Promise<{ status: number; body: unknown; replayed: boolean }> {
    const { key, endpoint, userId, payload } = params;
    if (!KEY_RE.test(key)) throw new BadRequestException({ code: 'bad_idempotency_key' });

    const requestHash = createHash('sha256')
      .update(JSON.stringify(payload ?? null))
      .digest('hex');
    const expiresAt = new Date(Date.now() + TTL_MS);

    // An expired key is treated as absent: drop it before the insert so the row
    // is not mistaken for a live replay candidate.
    await manager.query(`DELETE FROM idempotency_keys WHERE "key" = $1 AND endpoint = $2 AND user_id = $3 AND expires_at < now()`, [
      key,
      endpoint,
      userId,
    ]);

    // Concurrent requests with the same key wait here for the first transaction
    // to commit, then get zero rows and replay the stored response.
    const inserted = await manager.query<Array<{ id: number }>>(
      `INSERT INTO idempotency_keys ("key", endpoint, user_id, request_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("key", endpoint, user_id) DO NOTHING
       RETURNING id`,
      [key, endpoint, userId, requestHash, expiresAt],
    );

    if (inserted.length > 0) {
      const result = await fn();
      await manager.query(`UPDATE idempotency_keys SET response_status = $1, response_body = $2 WHERE id = $3`, [
        result.status,
        JSON.stringify(result.body),
        inserted[0].id,
      ]);
      return { status: result.status, body: result.body, replayed: false };
    }

    const rows = await manager.query<StoredRow[]>(
      `SELECT id, request_hash, response_status, response_body
         FROM idempotency_keys
        WHERE "key" = $1 AND endpoint = $2 AND user_id = $3`,
      [key, endpoint, userId],
    );
    const row = rows[0];
    if (!row) throw new HttpException({ code: 'internal_error' }, HttpStatus.INTERNAL_SERVER_ERROR);
    if (row.request_hash !== requestHash) {
      throw new HttpException({ code: 'idempotency_key_reuse' }, HttpStatus.UNPROCESSABLE_ENTITY);
    }
    return { status: row.response_status ?? 200, body: row.response_body, replayed: true };
  }

  /** Deletes expired keys; returns the number removed. Not scheduled yet (step 26+). */
  async cleanup(manager: EntityManager): Promise<number> {
    const rows = await manager.query<Array<{ id: number }>>(`DELETE FROM idempotency_keys WHERE expires_at < now() RETURNING id`);
    return rows.length;
  }
}
