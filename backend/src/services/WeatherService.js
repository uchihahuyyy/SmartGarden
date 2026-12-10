const CACHE_TTL_MS = 15 * 60 * 1000;

export class WeatherService {
  constructor({
    settingsService,
    fetchImpl = globalThis.fetch,
    nowFn = () => Date.now(),
  }) {
    this.settingsService = settingsService;
    this.fetchImpl = fetchImpl;
    this.nowFn = nowFn;
    this.cache = null; // { key, expiresAt, data }
  }

  async getForecast() {
    const settings = await this.settingsService.getRawSettings();
    const lat = Number(settings.latitude ?? 16.0544);
    const lon = Number(settings.longitude ?? 108.2022);
    const threshold = Number(settings.rainSkipProbability ?? 70);
    const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const now = this.nowFn();

    if (this.cache && this.cache.key === key && this.cache.expiresAt > now) {
      return {
        ...this.cache.data,
        rainSkipThreshold: threshold,
        weatherGuardEnabled: settings.weatherGuardEnabled,
        willSkipIrrigation:
          this.cache.data.next3hMaxRainProbability >= threshold,
        cached: true,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    timer.unref?.();

    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation_probability,precipitation,temperature_2m&forecast_days=1&timezone=auto`;
      const res = await this.fetchImpl(url, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Open-Meteo HTTP ${res.status}`);
      }
      const json = await res.json();
      const probs = (json?.hourly?.precipitation_probability || []).slice(0, 3);
      const precs = (json?.hourly?.precipitation || []).slice(0, 3);
      const temps = (json?.hourly?.temperature_2m || []).slice(0, 3);

      const next3hMaxRainProbability =
        probs.length > 0 ? Math.max(...probs.map((v) => Number(v) || 0)) : 0;
      const total3hPrecipitationMm =
        Math.round(
          precs.reduce((acc, v) => acc + (Number(v) || 0), 0) * 10
        ) / 10;
      const outdoorTempEstimate = temps.length > 0 ? Number(temps[0]) : null;

      const data = {
        available: true,
        latitude: lat,
        longitude: lon,
        next3hMaxRainProbability,
        total3hPrecipitationMm,
        outdoorTempEstimate,
        fetchedAt: new Date(now).toISOString(),
      };

      this.cache = {
        key,
        expiresAt: now + CACHE_TTL_MS,
        data,
      };

      return {
        ...data,
        rainSkipThreshold: threshold,
        weatherGuardEnabled: settings.weatherGuardEnabled,
        willSkipIrrigation: next3hMaxRainProbability >= threshold,
        cached: false,
      };
    } catch (err) {
      return {
        available: false,
        latitude: lat,
        longitude: lon,
        next3hMaxRainProbability: 0,
        total3hPrecipitationMm: 0,
        outdoorTempEstimate: null,
        rainSkipThreshold: threshold,
        weatherGuardEnabled: settings.weatherGuardEnabled,
        willSkipIrrigation: false,
        error: err?.message || 'Weather API unavailable',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async shouldSkipIrrigationForRain(scheduleGuardFlag = false) {
    const settings = await this.settingsService.getRawSettings();
    const guardActive = Boolean(
      scheduleGuardFlag || settings.weatherGuardEnabled
    );
    if (!guardActive) {
      return { skip: false };
    }

    const forecast = await this.getForecast();
    if (!forecast.available) {
      return { skip: false };
    }

    return {
      skip: forecast.next3hMaxRainProbability >= forecast.rainSkipThreshold,
      maxRainProbability: forecast.next3hMaxRainProbability,
      threshold: forecast.rainSkipThreshold,
    };
  }
}
