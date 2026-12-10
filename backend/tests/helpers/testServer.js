import http from 'node:http';
import { createDatabase } from '../../src/db/database.js';
import { createApp } from '../../src/app.js';

export async function createTestContext(overrides = {}) {
  const db = await createDatabase({
    sqlitePath: ':memory:',
    databaseUrl: '',
  });
  await db.migrate();

  const publishedMqtt = [];
  const fakeMqttWorker = overrides.mqttWorker ?? {
    isConnected: () => true,
    getSnapshot: () => ({
      connected: true,
      deviceStatus: 'ONLINE',
      telemetry: {
        temperature: 28.5,
        humidity: 64.0,
        soil: 40,
        waterLevel: 75,
        light: 60,
      },
      devices: {
        pump: 'OFF',
        growLight: 'OFF',
        roof: 'OPEN',
        mode: 'AUTO',
      },
    }),
    publishCommand: async (topic, payload) => {
      publishedMqtt.push({ topic, payload: String(payload) });
      return { ok: true };
    },
  };

  const config = {
    jwtAccessSecret: 'test_access_secret_at_least_32_characters_long!',
    jwtRefreshSecret: 'test_refresh_secret_at_least_32_characters_long!',
    jwtAccessExpiresIn: '15m',
    jwtRefreshDays: 7,
    corsOrigins: ['http://localhost:8081'],
    authRateLimitMax: overrides.authRateLimitMax ?? 50,
    ...overrides.config,
  };

  const { app, services } = createApp({
    db,
    config,
    mqttWorker: fakeMqttWorker,
    fetchImpl: overrides.fetchImpl,
    emailTransport: overrides.emailTransport,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function request(path, { method = 'GET', token, body } = {}) {
    const headers = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, body: json };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  }

  return {
    db,
    services,
    publishedMqtt,
    baseUrl,
    request,
    close,
  };
}
