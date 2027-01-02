import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { User, Session } from '../entities/core.entities';

// Unit tests for AuthService.changePassword with an in-memory fake
// transaction manager (no database). The row-lock query builder chain is
// stubbed to return the fixture user.
function makeService(user: Partial<User> | null) {
  const calls: { userUpdates: unknown[]; sessionUpdates: unknown[] } = {
    userUpdates: [],
    sessionUpdates: [],
  };
  const userRepo = {
    createQueryBuilder: () => ({
      setLock: () => ({
        where: () => ({ getOne: () => Promise.resolve(user) }),
      }),
    }),
    update: (criteria: unknown, patch: unknown) => {
      calls.userUpdates.push([criteria, patch]);
      return Promise.resolve();
    },
  };
  const sessionRepo = {
    update: (criteria: unknown, patch: unknown) => {
      calls.sessionUpdates.push([criteria, patch]);
      return Promise.resolve();
    },
  };
  const ds = {
    transaction: async (cb: (m: unknown) => Promise<unknown>) =>
      cb({
        getRepository: (entity: unknown) => (entity === User ? userRepo : sessionRepo),
      }),
  };
  const svc = new AuthService(userRepo as never, sessionRepo as never, ds as never, {} as never);
  return { svc, calls };
}

async function activeUser(password: string): Promise<Partial<User>> {
  return { id: 7, isActive: true, passwordHash: await bcrypt.hash(password, 4) };
}

function assertHttp(err: unknown, status: number, code?: string) {
  assert.ok(err instanceof HttpException, 'expected HttpException');
  assert.equal(err.getStatus(), status);
  if (code) assert.equal((err.getResponse() as { code?: string }).code, code);
}

void test('changePassword: success rehashes and revokes all sessions', async () => {
  const { svc, calls } = makeService(await activeUser('old-password-1'));
  const res = await svc.changePassword(7, 'old-password-1', 'new-password-2');
  assert.deepEqual(res, { ok: true });
  assert.equal(calls.userUpdates.length, 1);
  const [, patch] = calls.userUpdates[0] as [unknown, { passwordHash: string }];
  assert.ok(await bcrypt.compare('new-password-2', patch.passwordHash));
  assert.equal(calls.sessionUpdates.length, 1);
  const [criteria, sessionPatch] = calls.sessionUpdates[0] as [{ userId: number }, { revokedAt: Date }];
  assert.equal(criteria.userId, 7);
  assert.ok(sessionPatch.revokedAt instanceof Date);
});

void test('changePassword: wrong current password is 403 and writes nothing', async () => {
  const { svc, calls } = makeService(await activeUser('old-password-1'));
  await assert.rejects(svc.changePassword(7, 'not-the-password', 'new-password-2'), (err: unknown) => {
    assertHttp(err, 403, 'current_password_incorrect');
    return true;
  });
  assert.equal(calls.userUpdates.length, 0);
  assert.equal(calls.sessionUpdates.length, 0);
});

void test('changePassword: short or unchanged new password is 400', async () => {
  const { svc } = makeService(await activeUser('old-password-1'));
  await assert.rejects(svc.changePassword(7, 'old-password-1', 'short'), (err: unknown) => {
    assertHttp(err, 400, 'password_too_short');
    return true;
  });
  await assert.rejects(svc.changePassword(7, 'old-password-1', 'old-password-1'), (err: unknown) => {
    assertHttp(err, 400, 'password_unchanged');
    return true;
  });
});

void test('changePassword: inactive or missing user is 401', async () => {
  const inactive = makeService({ id: 7, isActive: false, passwordHash: 'x' });
  await assert.rejects(inactive.svc.changePassword(7, 'whatever-123', 'new-password-2'), (err: unknown) => {
    assertHttp(err, 401);
    return true;
  });
  const missing = makeService(null);
  await assert.rejects(missing.svc.changePassword(7, 'whatever-123', 'new-password-2'), (err: unknown) => {
    assertHttp(err, 401);
    return true;
  });
});

// Referenced so the Session import documents the revoked entity in tests.
void Session;
