import { GARDEN_LIMITS } from '../constants/mqttTopics.js';
import { AppError } from '../middlewares/errorHandler.js';

export function calculateVpdKpa(tempC, humidityPct) {
  if (
    tempC === null ||
    tempC === undefined ||
    humidityPct === null ||
    humidityPct === undefined ||
    Number.isNaN(Number(tempC)) ||
    Number.isNaN(Number(humidityPct))
  ) {
    return {
      vpdKpa: null,
      svpKpa: null,
      zone: 'unknown',
      label: 'Đang chờ dữ liệu nhiệt độ & độ ẩm không khí',
    };
  }

  const t = Number(tempC);
  const rh = Math.max(0, Math.min(100, Number(humidityPct)));
  const svp = 0.61078 * Math.exp((17.27 * t) / (t + 237.3));
  const vpd = svp * (1 - rh / 100);

  const vpdRounded = Math.round(vpd * 100) / 100;
  const svpRounded = Math.round(svp * 100) / 100;

  if (vpdRounded < 0.4) {
    return {
      vpdKpa: vpdRounded,
      svpKpa: svpRounded,
      zone: 'low',
      label: 'VPD thấp (< 0.4 kPa) — Nguy cơ đọng sương và nấm lá cao',
    };
  }
  if (vpdRounded <= 1.4) {
    return {
      vpdKpa: vpdRounded,
      svpKpa: svpRounded,
      zone: 'optimal',
      label: 'VPD lý tưởng (0.4–1.4 kPa) — Cây thoát hơi nước & quang hợp tối ưu',
    };
  }
  return {
    vpdKpa: vpdRounded,
    svpKpa: svpRounded,
    zone: 'high',
    label: 'VPD cao (> 1.4 kPa) — Không khí hanh khô, cây dễ mất nước & héo lá',
  };
}

function toPublicCrop(row, activeCropId = null) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    recommendedSoilThreshold: Number(row.recommended_soil_threshold),
    soilRange: [Number(row.soil_min), Number(row.soil_max)],
    tempRange: [Number(row.temp_min), Number(row.temp_max)],
    humidityRange: [Number(row.humidity_min), Number(row.humidity_max)],
    lightRange: [Number(row.light_min), Number(row.light_max)],
    isBuiltin: Boolean(row.is_builtin),
    isActive: activeCropId !== null && Number(row.id) === Number(activeCropId),
  };
}

export class AgronomyService {
  constructor({
    db,
    settingsService,
    telemetryService,
    mqttWorker,
    auditService = null,
  }) {
    this.db = db;
    this.settingsService = settingsService;
    this.telemetryService = telemetryService;
    this.mqttWorker = mqttWorker;
    this.auditService = auditService;
  }

  async listCrops() {
    const settings = await this.settingsService.getRawSettings();
    const rows = await this.db.all('SELECT * FROM crop_profiles ORDER BY id ASC');
    return rows.map((r) => toPublicCrop(r, settings.activeCropId));
  }

  async createCrop(actor, input, ipAddress = '') {
    const slug = input.name
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') + `-${Date.now().toString(36)}`;

    const createdAt = new Date().toISOString();
    const res = await this.db.run(
      `INSERT INTO crop_profiles (
        slug, name, description, recommended_soil_threshold,
        soil_min, soil_max, temp_min, temp_max,
        humidity_min, humidity_max, light_min, light_max,
        is_builtin, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      RETURNING *`,
      [
        slug,
        input.name.trim(),
        input.description?.trim() || '',
        input.recommendedSoilThreshold,
        input.soilMin,
        input.soilMax,
        input.tempMin,
        input.tempMax,
        input.humidityMin,
        input.humidityMax,
        input.lightMin,
        input.lightMax,
        createdAt,
      ]
    );

    const crop = toPublicCrop(res.row);
    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'CROP_CREATED',
        targetType: 'CROP_PROFILE',
        targetId: crop.id,
        metadata: { name: crop.name },
        ipAddress,
      });
    }
    return crop;
  }

  async applyCrop(actor, cropId, ipAddress = '') {
    const row = await this.db.get('SELECT * FROM crop_profiles WHERE id = ?', [
      cropId,
    ]);
    if (!row) {
      throw new AppError(
        404,
        'Không tìm thấy hồ sơ cây trồng yêu cầu.',
        'CROP_NOT_FOUND'
      );
    }

    const updated = await this.settingsService.updateSettings(
      {
        activeCropId: row.id,
        soilThreshold: Number(row.recommended_soil_threshold),
      },
      actor,
      ipAddress
    );

    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'CROP_APPLIED',
        targetType: 'CROP_PROFILE',
        targetId: row.id,
        metadata: {
          cropName: row.name,
          soilThreshold: Number(row.recommended_soil_threshold),
        },
        ipAddress,
      });
    }

    return {
      crop: toPublicCrop(row, row.id),
      ...updated,
    };
  }

  async getDiagnostics() {
    const settings = await this.settingsService.getRawSettings();
    const latest = await this.telemetryService.getLatest();
    const liveTel = latest.live?.telemetry || {};
    const dbTel = latest.persisted || {};

    const telemetry = {
      temperature: liveTel.temperature ?? dbTel.temperature ?? null,
      humidity: liveTel.humidity ?? dbTel.humidity ?? null,
      soil: liveTel.soil ?? dbTel.soil ?? null,
      waterLevel: liveTel.waterLevel ?? dbTel.waterLevel ?? null,
      light: liveTel.light ?? dbTel.light ?? null,
    };

    let cropRow = null;
    if (settings.activeCropId) {
      cropRow = await this.db.get('SELECT * FROM crop_profiles WHERE id = ?', [
        settings.activeCropId,
      ]);
    }
    const activeCrop = cropRow ? toPublicCrop(cropRow, cropRow.id) : null;

    const targetRanges = activeCrop
      ? {
          soil: activeCrop.soilRange,
          temp: activeCrop.tempRange,
          humidity: activeCrop.humidityRange,
          light: activeCrop.lightRange,
        }
      : {
          soil: [settings.soilThreshold, Math.min(100, settings.soilThreshold + 35)],
          temp: [18, 32],
          humidity: [45, 85],
          light: [30, 90],
        };

    const vpd = calculateVpdKpa(telemetry.temperature, telemetry.humidity);

    let score = 100;
    const recommendations = [];

    if (
      telemetry.waterLevel !== null &&
      telemetry.waterLevel <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT
    ) {
      score -= 35;
      recommendations.push(
        `Khẩn cấp: Mực nước bồn chỉ còn ${telemetry.waterLevel}% (≤ 15%). Cần châm thêm nước để mở khóa máy bơm.`
      );
    }

    if (telemetry.soil !== null) {
      if (telemetry.soil < targetRanges.soil[0]) {
        score -= 18;
        recommendations.push(
          `Độ ẩm đất (${telemetry.soil}%) thấp hơn dải tối ưu ${targetRanges.soil[0]}–${targetRanges.soil[1]}%. Nên tưới bổ sung.`
        );
      } else if (telemetry.soil > targetRanges.soil[1] + 10) {
        score -= 12;
        recommendations.push(
          `Độ ẩm đất (${telemetry.soil}%) đang khá cao — tạm ngưng tưới để rễ thông thoáng.`
        );
      }
    }

    if (telemetry.temperature !== null) {
      if (telemetry.temperature > targetRanges.temp[1]) {
        score -= 15;
        recommendations.push(
          `Nhiệt độ (${telemetry.temperature.toFixed(1)}°C) vượt ngưỡng ưa thích ${targetRanges.temp[1]}°C${activeCrop ? ` của ${activeCrop.name}` : ''}.`
        );
      } else if (telemetry.temperature < targetRanges.temp[0]) {
        score -= 10;
        recommendations.push(
          `Nhiệt độ (${telemetry.temperature.toFixed(1)}°C) thấp hơn mức tối ưu ${targetRanges.temp[0]}°C.`
        );
      }
    }

    if (vpd.zone === 'low') {
      score -= 12;
      recommendations.push(
        `Chỉ số VPD thấp (${vpd.vpdKpa} kPa) — không khí bí ẩm, nên hạn chế tưới buổi tối để phòng nấm lá.`
      );
    } else if (vpd.zone === 'high') {
      score -= 12;
      recommendations.push(
        `Chỉ số VPD cao (${vpd.vpdKpa} kPa) — tốc độ bốc hơi mạnh, nên che nắng hoặc phun sương làm mát.`
      );
    }

    if (telemetry.light !== null && telemetry.light < targetRanges.light[0]) {
      score -= 8;
      recommendations.push(
        `Ánh sáng (${telemetry.light}%) dưới ngưỡng tối ưu ${targetRanges.light[0]}% — đèn quang hợp sẽ hỗ trợ bổ sung.`
      );
    }

    if (recommendations.length === 0) {
      recommendations.push(
        activeCrop
          ? `Môi trường hiện tại rất lý tưởng cho ${activeCrop.name}. Duy trì chế độ Tự động.`
          : 'Tất cả thông số môi trường và VPD đều nằm trong ngưỡng an toàn & cân bằng.'
      );
    }

    const healthScore = Math.max(0, Math.min(100, Math.round(score)));
    const grade =
      healthScore >= 85
        ? 'Xuất sắc'
        : healthScore >= 70
        ? 'Tốt'
        : healthScore >= 50
        ? 'Cần chú ý'
        : 'Nguy cơ cao';

    return {
      healthScore,
      grade,
      vpd,
      activeCrop,
      telemetry,
      recommendations,
    };
  }
}
