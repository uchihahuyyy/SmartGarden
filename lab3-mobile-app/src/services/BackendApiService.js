const STORAGE_KEY = 'smartgarden_backend_session_v1';
const DEFAULT_BASE_URL =
  (typeof process !== 'undefined' &&
    process.env &&
    process.env.EXPO_PUBLIC_BACKEND_URL) ||
  'http://localhost:4000';

function getDefaultStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

/**
 * BackendApiService v2.0 - Lớp dịch vụ (Singleton + Observer) kết nối Sidecar Backend REST + SSE.
 *
 * Bổ sung v2.0:
 *   - Thu hồi phiên từ phía Server khi logout + Đổi mật khẩu (changePassword).
 *   - Thư viện hồ sơ cây trồng (fetchCrops, applyCrop), Chẩn đoán sức khỏe & VPD (fetchDiagnostics),
 *     Dự báo mưa Open-Meteo (fetchWeatherForecast).
 *   - Tưới nhanh (quickRun), Chạy thử ngay (runScheduleNow), Dừng khẩn cấp (stopActiveRuns),
 *     Luồng thời gian thực SSE (subscribeRealtimeStream) và liên kết xuất báo cáo Excel CSV.
 */
export class BackendApiService {
  constructor({
    baseUrl = DEFAULT_BASE_URL,
    storage = getDefaultStorage(),
    fetchImpl = globalThis.fetch,
  } = {}) {
    this.storage = storage;
    this.fetchImpl =
      fetchImpl === globalThis.fetch && typeof globalThis.fetch === 'function'
        ? globalThis.fetch.bind(globalThis)
        : fetchImpl;
    this.listeners = new Set();
    this._refreshPromise = null;
    this._sseSource = null;

    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.accessToken = null;
    this.refreshToken = null;

    this.state = {
      baseUrl: this.baseUrl,
      backendStatus: 'unknown',
      health: null,
      user: null,
      isAuthenticated: false,
      isAdmin: false,
      lastError: null,
    };

    this._restoreSession();
  }

  _restoreSession() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.baseUrl) {
        const savedUrl = normalizeBaseUrl(parsed.baseUrl);
        const isSavedLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(savedUrl);
        const isDefaultRemote = !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(DEFAULT_BASE_URL);
        if (!(isSavedLocalhost && isDefaultRemote)) {
          this.baseUrl = savedUrl;
        }
      }
      this.accessToken = parsed.accessToken || null;
      this.refreshToken = parsed.refreshToken || null;
      const user = parsed.user || null;
      this.state = {
        ...this.state,
        baseUrl: this.baseUrl,
        user,
        isAuthenticated: Boolean(this.accessToken && user),
        isAdmin: user?.role === 'admin',
      };
    } catch {
      // Ignore corrupted local session
    }
  }

  _persistSession() {
    if (!this.storage) return;
    try {
      this.storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          baseUrl: this.baseUrl,
          accessToken: this.accessToken,
          refreshToken: this.refreshToken,
          user: this.state.user,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  getState() {
    return this.state;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  _emit(partial) {
    this.state = {
      ...this.state,
      ...partial,
    };
    this.listeners.forEach((fn) => fn(this.state));
  }

  setBaseUrl(nextUrl) {
    this.baseUrl = normalizeBaseUrl(nextUrl);
    this._emit({ baseUrl: this.baseUrl, lastError: null });
    this._persistSession();
  }

  getDocsUrl() {
    return `${this.baseUrl}/api/docs`;
  }

  getReportCsvUrl(kind = 'telemetry', range = '24h') {
    const safeKind = kind === 'events' ? 'events' : 'telemetry';
    const tokenParam = this.accessToken
      ? `&token=${encodeURIComponent(this.accessToken)}`
      : '';
    return `${this.baseUrl}/api/v1/reports/${safeKind}.csv?range=${encodeURIComponent(
      range
    )}${tokenParam}`;
  }

  subscribeRealtimeStream(onEvent) {
    if (
      typeof globalThis === 'undefined' ||
      typeof globalThis.EventSource === 'undefined' ||
      !this.accessToken
    ) {
      return () => {};
    }

    const url = `${this.baseUrl}/api/v1/stream?token=${encodeURIComponent(
      this.accessToken
    )}`;
    let es;
    try {
      es = new globalThis.EventSource(url);
    } catch {
      return () => {};
    }

    const eventNames = [
      'connected',
      'event.created',
      'schedule.started',
      'schedule.completed',
      'schedule.stopped',
      'schedules.updated',
      'settings.updated',
    ];

    eventNames.forEach((evtName) => {
      es.addEventListener(evtName, (ev) => {
        try {
          const parsed = JSON.parse(ev.data || '{}');
          onEvent(evtName, parsed);
        } catch {
          // Ignore malformed event data
        }
      });
    });

    return () => {
      try {
        es.close();
      } catch {
        // Already closed
      }
    };
  }

  async checkHealth() {
    this._emit({ backendStatus: 'checking' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    timer.unref?.();

    try {
      const res = await this.fetchImpl(`${this.baseUrl}/api/v1/health`, {
        method: 'GET',
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        this._emit({
          backendStatus: 'online',
          health: {
            version: json.version || '1.0.0',
            db: json.db,
            mqtt: json.mqtt,
            uptimeSec: json.uptimeSec ?? 0,
            timestamp: json.timestamp,
          },
          lastError: null,
        });
        return { ok: true, ...json };
      }
      this._emit({
        backendStatus: 'offline',
        lastError: json?.error || `HTTP ${res.status}`,
      });
      return { ok: false, error: json?.error || `HTTP ${res.status}` };
    } catch (err) {
      const msg =
        'Backend chưa bật hoặc không thể kết nối (đang chạy chế độ MQTT trực tiếp).';
      this._emit({
        backendStatus: 'offline',
        lastError: msg,
      });
      return { ok: false, error: msg, cause: err?.message };
    } finally {
      clearTimeout(timer);
    }
  }

  async _tryRefreshTokens() {
    if (!this.refreshToken) return false;
    if (this._refreshPromise) {
      return this._refreshPromise;
    }

    this._refreshPromise = (async () => {
      try {
        const res = await this.fetchImpl(`${this.baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: this.refreshToken }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          this._clearSessionLocal();
          return false;
        }
        this.accessToken = json.accessToken;
        this.refreshToken = json.refreshToken;
        this._emit({
          user: json.user,
          isAuthenticated: true,
          isAdmin: json.user?.role === 'admin',
          backendStatus: 'online',
        });
        this._persistSession();
        return true;
      } catch {
        return false;
      } finally {
        this._refreshPromise = null;
      }
    })();

    return this._refreshPromise;
  }

  async _request(
    path,
    { method = 'GET', body, auth = true, retryOn401 = true, timeoutMs = 8000 } = {}
  ) {
    const headers = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (auth && this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();

    try {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (res.status === 401 && auth && retryOn401 && this.refreshToken) {
        clearTimeout(timer);
        const refreshed = await this._tryRefreshTokens();
        if (refreshed) {
          return this._request(path, { method, body, auth, retryOn401: false });
        }
      }

      const json = await res.json().catch(() => null);
      this._emit({ backendStatus: 'online' });

      if (!res.ok || !json?.ok) {
        const errMsg = json?.error || `Yêu cầu thất bại (HTTP ${res.status}).`;
        return { ok: false, status: res.status, error: errMsg };
      }

      return json;
    } catch {
      const msg = 'Không thể kết nối tới máy chủ Backend.';
      this._emit({ backendStatus: 'offline', lastError: msg });
      return { ok: false, status: 0, error: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------- AUTH & USERS ----------------
  async register({ email, password, fullName }) {
    const res = await this._request('/api/v1/auth/register', {
      method: 'POST',
      auth: false,
      body: { email, password, fullName },
    });
    if (res.ok) {
      this._applyAuthResult(res);
    }
    return res;
  }

  async login({ email, password }) {
    const res = await this._request('/api/v1/auth/login', {
      method: 'POST',
      auth: false,
      body: { email, password },
    });
    if (res.ok) {
      this._applyAuthResult(res);
    }
    return res;
  }

  async changePassword({ currentPassword, newPassword }) {
    const res = await this._request('/api/v1/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    if (res.ok) {
      this._applyAuthResult(res);
    }
    return res;
  }

  _applyAuthResult(res) {
    this.accessToken = res.accessToken;
    this.refreshToken = res.refreshToken;
    this._emit({
      user: res.user,
      isAuthenticated: true,
      isAdmin: res.user?.role === 'admin',
      lastError: null,
    });
    this._persistSession();
  }

  _clearSessionLocal() {
    this.accessToken = null;
    this.refreshToken = null;
    this._emit({
      user: null,
      isAuthenticated: false,
      isAdmin: false,
    });
    this._persistSession();
  }

  async logout() {
    const tokenToRevoke = this.refreshToken;
    this._clearSessionLocal();
    if (tokenToRevoke) {
      try {
        await this.fetchImpl(`${this.baseUrl}/api/v1/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: tokenToRevoke }),
        });
      } catch {
        // Best-effort revocation if offline
      }
    }
    return { ok: true };
  }

  async fetchUsers() {
    return this._request('/api/v1/users');
  }

  async updateUser(id, patch) {
    return this._request(`/api/v1/users/${id}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  async fetchAuditLogs(limit = 25) {
    return this._request(`/api/v1/audit-logs?limit=${limit}`);
  }

  async fetchMetrics() {
    return this._request('/api/v1/metrics');
  }

  // ---------------- TELEMETRY & AGRONOMY ----------------
  async fetchTelemetryHistory(range = '1h') {
    return this._request(
      `/api/v1/telemetry/history?range=${encodeURIComponent(range)}`
    );
  }

  async fetchTelemetrySummary(range = '24h') {
    return this._request(
      `/api/v1/telemetry/summary?range=${encodeURIComponent(range)}`
    );
  }

  async fetchCrops() {
    return this._request('/api/v1/crops');
  }

  async applyCrop(cropId) {
    return this._request(`/api/v1/crops/${cropId}/apply`, {
      method: 'POST',
    });
  }

  async fetchDiagnostics() {
    return this._request('/api/v1/analytics/diagnostics');
  }

  async fetchWeatherForecast() {
    return this._request('/api/v1/weather/forecast');
  }

  // ---------------- EVENTS ----------------
  async fetchEvents({ severity = '', page = 1, limit = 30 } = {}) {
    const q = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (severity) q.set('severity', severity);
    return this._request(`/api/v1/events?${q.toString()}`);
  }

  // ---------------- SCHEDULES & QUICK RUN ----------------
  async fetchSchedules() {
    return this._request('/api/v1/schedules');
  }

  async fetchActiveRuns() {
    return this._request('/api/v1/schedules/active');
  }

  async quickRun({ targetDevice = 'PUMP', durationMinutes = 3, label } = {}) {
    return this._request('/api/v1/schedules/quick-run', {
      method: 'POST',
      body: { targetDevice, durationMinutes, label },
    });
  }

  async runScheduleNow(id) {
    return this._request(`/api/v1/schedules/${id}/run-now`, {
      method: 'POST',
    });
  }

  async stopActiveRuns() {
    return this._request('/api/v1/schedules/stop-active', {
      method: 'POST',
    });
  }

  async createSchedule(payload) {
    return this._request('/api/v1/schedules', {
      method: 'POST',
      body: payload,
    });
  }

  async updateSchedule(id, patch) {
    return this._request(`/api/v1/schedules/${id}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  async deleteSchedule(id) {
    return this._request(`/api/v1/schedules/${id}`, {
      method: 'DELETE',
    });
  }

  // ---------------- SETTINGS & ALERTS ----------------
  async fetchSettings() {
    return this._request('/api/v1/settings');
  }

  async updateSettings(patch) {
    return this._request('/api/v1/settings', {
      method: 'PUT',
      body: patch,
    });
  }

  async sendTestNotification() {
    return this._request('/api/v1/settings/test-notify', {
      method: 'POST',
    });
  }

  // ---------------- AI AGENT COPILOT (MUSE SPARK) ----------------
  async fetchAiStatus() {
    return this._request('/api/v1/ai/status');
  }

  async fetchAiHistory(limit = 30) {
    return this._request(`/api/v1/ai/history?limit=${limit}`);
  }

  async clearAiHistory() {
    return this._request('/api/v1/ai/history', {
      method: 'DELETE',
    });
  }

  async sendAiChat({ message, autoExecute = false, imageBase64 = null }) {
    return this._request('/api/v1/ai/chat', {
      method: 'POST',
      timeoutMs: 30000,
      body: {
        message,
        autoExecute: Boolean(autoExecute),
        imageBase64: imageBase64 || null,
      },
    });
  }

  async executeAiAction(token) {
    return this._request(
      `/api/v1/ai/actions/${encodeURIComponent(token)}/execute`,
      {
        method: 'POST',
        timeoutMs: 15000,
      }
    );
  }

  async cancelAiAction(token) {
    return this._request(
      `/api/v1/ai/actions/${encodeURIComponent(token)}/cancel`,
      {
        method: 'POST',
      }
    );
  }
}

export const backendApiService = new BackendApiService();
