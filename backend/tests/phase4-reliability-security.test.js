import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createTestContext } from './helpers/testServer.js';
import { BackendMqttWorker } from '../src/mqtt/BackendMqttWorker.js';

async function setupAdminAndViewer(ctx) {
  const admin = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'admin@smartgarden.vn',
      password: 'AdminPassword123',
      fullName: 'Chu Vuon',
    },
  });
  const viewer = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'staff@smartgarden.vn',
      password: 'StaffPassword123',
      fullName: 'Nhan Vien',
    },
  });
  return { admin: admin.body, viewer: viewer.body };
}

test('refresh token reuse detection revokes entire token family when a rotated token is replayed', async () => {
  const ctx = await createTestContext();
  try {
    const reg = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'sec@smartgarden.vn',
        password: 'SecurePassword123',
        fullName: 'Sec Owner',
      },
    });
    const tokenGen1 = reg.body.refreshToken;

    // Legitimate rotation Gen1 -> Gen2
    const rot1 = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: tokenGen1 },
    });
    assert.equal(rot1.status, 200);
    const tokenGen2 = rot1.body.refreshToken;

    // Attacker replays stolen Gen1 -> MUST fail 401 AND revoke Gen2 in the same family!
    const stolenReplay = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: tokenGen1 },
    });
    assert.equal(stolenReplay.status, 401);

    // Now even Gen2 MUST be rejected because the whole family was compromised
    const victimNextRefresh = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: tokenGen2 },
    });
    assert.equal(victimNextRefresh.status, 401);
  } finally {
    await ctx.close();
  }
});

test('logout revokes refreshToken and change-password invalidates old sessions', async () => {
  const ctx = await createTestContext();
  try {
    const reg = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'user@smartgarden.vn',
        password: 'OldPassword123',
        fullName: 'User',
      },
    });

    const changed = await ctx.request('/api/v1/auth/change-password', {
      method: 'POST',
      token: reg.body.accessToken,
      body: {
        currentPassword: 'OldPassword123',
        newPassword: 'NewStrongPassword456',
      },
    });
    assert.equal(changed.status, 200);
    assert.ok(changed.body.accessToken);

    // Old refreshToken from before password change MUST fail
    const oldRefresh = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: reg.body.refreshToken },
    });
    assert.equal(oldRefresh.status, 401);

    // Explicit logout revokes the new refreshToken
    const logoutRes = await ctx.request('/api/v1/auth/logout', {
      method: 'POST',
      token: changed.body.accessToken,
      body: { refreshToken: changed.body.refreshToken },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: changed.body.refreshToken },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await ctx.close();
  }
});

test('admin user management enforces self-lock protection, disables user access immediately, and writes audit_logs', async () => {
  const ctx = await createTestContext();
  try {
    const { admin, viewer } = await setupAdminAndViewer(ctx);

    // Admin cannot demote or deactivate themselves
    const selfLock = await ctx.request(`/api/v1/users/${admin.user.id}`, {
      method: 'PATCH',
      token: admin.accessToken,
      body: { isActive: false },
    });
    assert.equal(selfLock.status, 400);

    // Admin deactivates viewer account
    const disableViewer = await ctx.request(`/api/v1/users/${viewer.user.id}`, {
      method: 'PATCH',
      token: admin.accessToken,
      body: { isActive: false },
    });
    assert.equal(disableViewer.status, 200);
    assert.equal(disableViewer.body.user.isActive, false);

    // Disabled viewer's existing accessToken MUST immediately be blocked on protected endpoints
    const blockedMe = await ctx.request('/api/v1/auth/me', {
      token: viewer.accessToken,
    });
    assert.equal(blockedMe.status, 403);

    // Audit trail records the administrative action
    const audits = await ctx.request('/api/v1/audit-logs', {
      token: admin.accessToken,
    });
    assert.equal(audits.status, 200);
    assert.ok(audits.body.logs.some((l) => l.action === 'USER_UPDATED'));
  } finally {
    await ctx.close();
  }
});

test('ScheduleService quick-run persists active_schedule_runs, supports crash recovery of expired runs, and emergency stop', async () => {
  const ctx = await createTestContext();
  try {
    const { admin } = await setupAdminAndViewer(ctx);

    // Start a 5-minute quick run via API
    const quick = await ctx.request('/api/v1/schedules/quick-run', {
      method: 'POST',
      token: admin.accessToken,
      body: {
        targetDevice: 'PUMP',
        durationMinutes: 5,
        label: 'Tuoi nhanh demo',
      },
    });
    assert.equal(quick.status, 201);

    const activeList = await ctx.request('/api/v1/schedules/active', {
      token: admin.accessToken,
    });
    assert.equal(activeList.status, 200);
    assert.equal(activeList.body.activeRuns.length, 1);
    assert.ok(activeList.body.activeRuns[0].remainingSeconds > 0);

    // Emergency stop turns device OFF and restores AUTO mode immediately
    ctx.publishedMqtt.length = 0;
    const stopRes = await ctx.request('/api/v1/schedules/stop-active', {
      method: 'POST',
      token: admin.accessToken,
    });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.body.stopped, 1);
    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/pump/set', payload: 'OFF' },
      { topic: 'smartgarden/mode/set', payload: 'AUTO' },
    ]);

    // Simulate a server crash during an active run whose expected_end_at already passed 2 minutes ago
    const pastStart = new Date(Date.now() - 7 * 60 * 1000).toISOString();
    const pastEnd = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    await ctx.db.run(
      `INSERT INTO active_schedule_runs (
        schedule_id, label, target_device, target_topic,
        previous_mode, started_at, expected_end_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'running')`,
      [null, 'Crash Run', 'PUMP', 'smartgarden/pump/set', 'AUTO', pastStart, pastEnd]
    );

    ctx.publishedMqtt.length = 0;
    const rec = await ctx.services.scheduleService.recoverActiveRuns(new Date());
    assert.equal(rec.expiredStopped, 1);
    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/pump/set', payload: 'OFF' },
      { topic: 'smartgarden/mode/set', payload: 'AUTO' },
    ]);
  } finally {
    await ctx.close();
  }
});

test('BackendMqttWorker closed-loop publishAndVerifyState retries until ESP32 confirms state topic', async () => {
  const published = [];
  class FakeClient extends EventEmitter {
    constructor() {
      super();
      this.connected = true;
    }
    subscribe(_t, _o, cb) {
      cb?.(null);
    }
    publish(topic, payload, opts, cb) {
      published.push({ topic, payload, opts });
      cb?.(null);
      // Simulate first packet dropped on Wokwi, second retry triggers ESP32 state confirmation!
      if (published.length === 2 && topic === 'smartgarden/mode/set') {
        setTimeout(() => {
          this.emit('message', 'smartgarden/mode/state', Buffer.from('MANUAL'), {
            retain: true,
          });
        }, 15);
      }
    }
    end(_f, _o, cb) {
      cb?.();
    }
  }

  const fakeClient = new FakeClient();
  const worker = new BackendMqttWorker({
    config: {
      mqttEnabled: true,
      mqttHost: 'example.emqxsl.com',
      mqttPort: 8883,
      mqttUsername: 'backend',
      mqttPassword: 'pw',
    },
    connectFn: () => fakeClient,
  });
  worker.start();
  fakeClient.emit('connect');

  const res = await worker.publishAndVerifyState(
    'smartgarden/mode/set',
    'MANUAL',
    (snap) => snap.devices.mode === 'MANUAL',
    { timeoutMs: 60, maxAttempts: 2 }
  );
  assert.equal(res.confirmed, true);
  assert.equal(published.length, 2);
  await worker.stop();
});
