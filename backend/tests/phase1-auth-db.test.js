import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './helpers/testServer.js';

test('database migration initializes default garden_settings idempotently', async () => {
  const ctx = await createTestContext();
  try {
    // Re-running migrate must not duplicate singleton settings row
    await ctx.db.migrate();
    const rows = await ctx.db.all('SELECT * FROM garden_settings');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].soil_threshold, 30);
    assert.equal(rows[0].sample_interval_sec, 30);
    assert.equal(rows[0].alert_cooldown_min, 10);
  } finally {
    await ctx.close();
  }
});

test('GET /api/v1/health reports db and mqtt status with security headers', async () => {
  const ctx = await createTestContext();
  try {
    const res = await ctx.request('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.body.ok, true);
    assert.equal(res.body.db, 'connected');
    assert.equal(res.body.mqtt, 'connected');
  } finally {
    await ctx.close();
  }
});

test('first registered user gets admin role while second user is forced to viewer despite mass-assignment attempt', async () => {
  const ctx = await createTestContext();
  try {
    const first = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'Admin@SmartGarden.vn',
        password: 'StrongPassword123',
        fullName: 'Chu Vuon',
      },
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.user.email, 'admin@smartgarden.vn');
    assert.equal(first.body.user.role, 'admin');
    assert.equal(first.body.user.password_hash, undefined);
    assert.equal(first.body.user.passwordHash, undefined);
    assert.ok(first.body.accessToken);
    assert.ok(first.body.refreshToken);

    // Second user tries to escalate privileges via role: 'admin' in request body
    const second = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'guest@smartgarden.vn',
        password: 'StrongPassword123',
        fullName: 'Khach Xem',
        role: 'admin',
      },
    });
    assert.equal(second.status, 201);
    assert.equal(second.body.user.role, 'viewer');
  } finally {
    await ctx.close();
  }
});

test('registration rejects weak passwords and case-insensitive duplicate emails', async () => {
  const ctx = await createTestContext();
  try {
    const weak = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'user@smartgarden.vn',
        password: '123',
        fullName: 'Short Pass',
      },
    });
    assert.equal(weak.status, 400);

    const ok = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'user@smartgarden.vn',
        password: 'ValidPassword123',
        fullName: 'Valid User',
      },
    });
    assert.equal(ok.status, 201);

    const dup = await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'USER@smartgarden.vn',
        password: 'ValidPassword123',
        fullName: 'Duplicate User',
      },
    });
    assert.equal(dup.status, 409);
  } finally {
    await ctx.close();
  }
});

test('login, /me auth guard, token type isolation, and single-use refresh token rotation', async () => {
  const ctx = await createTestContext();
  try {
    await ctx.request('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'owner@smartgarden.vn',
        password: 'GardenSecret99',
        fullName: 'Owner',
      },
    });

    const badLogin = await ctx.request('/api/v1/auth/login', {
      method: 'POST',
      body: {
        email: 'owner@smartgarden.vn',
        password: 'WrongPassword99',
      },
    });
    assert.equal(badLogin.status, 401);

    const login = await ctx.request('/api/v1/auth/login', {
      method: 'POST',
      body: {
        email: 'OWNER@smartgarden.vn',
        password: 'GardenSecret99',
      },
    });
    assert.equal(login.status, 200);
    const { accessToken, refreshToken } = login.body;

    // Unauthenticated /me rejected
    const noTokenMe = await ctx.request('/api/v1/auth/me');
    assert.equal(noTokenMe.status, 401);

    // Refresh token MUST NOT be accepted as a Bearer access token
    const refreshAsAccess = await ctx.request('/api/v1/auth/me', {
      token: refreshToken,
    });
    assert.equal(refreshAsAccess.status, 401);

    // Valid access token works
    const me = await ctx.request('/api/v1/auth/me', { token: accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'owner@smartgarden.vn');

    // Refresh token rotation: succeeds once, then rejects replay of old refreshToken
    const rotated = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken },
    });
    assert.equal(rotated.status, 200);
    assert.ok(rotated.body.accessToken);
    assert.ok(rotated.body.refreshToken);
    assert.notEqual(rotated.body.refreshToken, refreshToken);

    const replayOld = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken },
    });
    assert.equal(replayOld.status, 401);
  } finally {
    await ctx.close();
  }
});
