import crypto from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../middlewares/errorHandler.js';

const TimeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const TOOL_SCHEMAS = {
  get_weekly_anomalies: z.object({
    days: z.coerce.number().int().min(1).max(30).default(7),
  }),
  quick_run_device: z.object({
    targetDevice: z.enum(['PUMP', 'GROWLIGHT']),
    durationMinutes: z.coerce.number().int().min(1).max(30),
    label: z.string().trim().min(2).max(80).default('AI kích hoạt nhanh'),
  }),
  stop_active_runs: z.object({}),
  create_schedule: z.object({
    label: z.string().trim().min(2).max(80),
    targetDevice: z.enum(['PUMP', 'GROWLIGHT']),
    startTime: z.string().regex(TimeRegex, 'Giờ phải theo định dạng HH:mm'),
    durationMinutes: z.coerce.number().int().min(1).max(120),
    daysOfWeek: z
      .array(z.coerce.number().int().min(1).max(7))
      .min(1)
      .default([1, 2, 3, 4, 5, 6, 7]),
    weatherGuardEnabled: z.boolean().default(true),
    skipIfSoilAbove: z.coerce.number().int().min(0).max(100).nullable().optional(),
  }),
  toggle_schedule: z.object({
    scheduleId: z.coerce.number().int().positive(),
    enabled: z.boolean(),
  }),
  delete_schedule: z.object({
    scheduleId: z.coerce.number().int().positive(),
  }),
  apply_crop_profile: z.object({
    cropSlugOrId: z.union([
      z.string().trim().min(1).max(80),
      z.coerce.number().int().positive(),
    ]),
  }),
  update_soil_threshold: z.object({
    soilThreshold: z.coerce.number().int().min(0).max(100),
  }),
};

const MUTATING_TOOLS = new Set([
  'quick_run_device',
  'stop_active_runs',
  'create_schedule',
  'toggle_schedule',
  'delete_schedule',
  'apply_crop_profile',
  'update_soil_threshold',
]);

const OPENAI_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'quick_run_device',
      description: 'Bật nhanh Máy bơm (PUMP) hoặc Đèn quang hợp (GROWLIGHT) từ 1 đến 30 phút rồi tự tắt và hoàn trả chế độ AUTO.',
      parameters: {
        type: 'object',
        properties: {
          targetDevice: { type: 'string', enum: ['PUMP', 'GROWLIGHT'] },
          durationMinutes: { type: 'integer', minimum: 1, maximum: 30 },
          label: { type: 'string' },
        },
        required: ['targetDevice', 'durationMinutes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'stop_active_runs',
      description: 'Dừng khẩn cấp mọi phiên tưới/bật đèn đang chạy và khôi phục chế độ AUTO.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_schedule',
      description: 'Tạo lịch hẹn tự động tưới cây hoặc bật đèn định kỳ theo khung giờ HH:mm.',
      parameters: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          targetDevice: { type: 'string', enum: ['PUMP', 'GROWLIGHT'] },
          startTime: { type: 'string', description: 'Định dạng 24h HH:mm, ví dụ 06:00' },
          durationMinutes: { type: 'integer', minimum: 1, maximum: 120 },
          daysOfWeek: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 } },
          weatherGuardEnabled: { type: 'boolean' },
          skipIfSoilAbove: { type: 'integer', minimum: 0, maximum: 100 },
        },
        required: ['label', 'targetDevice', 'startTime', 'durationMinutes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'toggle_schedule',
      description: 'Bật hoặc tắt một lịch hẹn đã có theo ID.',
      parameters: {
        type: 'object',
        properties: {
          scheduleId: { type: 'integer' },
          enabled: { type: 'boolean' },
        },
        required: ['scheduleId', 'enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_schedule',
      description: 'Xóa một lịch hẹn theo ID.',
      parameters: {
        type: 'object',
        properties: { scheduleId: { type: 'integer' } },
        required: ['scheduleId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_crop_profile',
      description: 'Chuyển cấu hình vườn sang hồ sơ cây trồng (leafy-greens, cherry-tomato, strawberry, orchid, succulent hoặc ID).',
      parameters: {
        type: 'object',
        properties: { cropSlugOrId: { type: 'string' } },
        required: ['cropSlugOrId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_soil_threshold',
      description: 'Cập nhật ngưỡng độ ẩm đất tự động tưới (0–100%) xuống SQL và ESP32.',
      parameters: {
        type: 'object',
        properties: { soilThreshold: { type: 'integer', minimum: 0, maximum: 100 } },
        required: ['soilThreshold'],
      },
    },
  },
];

function stripVietnamese(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function describeToolAction(tool, args) {
  switch (tool) {
    case 'quick_run_device':
      return `Bật ${args.targetDevice === 'PUMP' ? 'Máy bơm' : 'Đèn quang hợp'} trong ${args.durationMinutes} phút (${args.label})`;
    case 'stop_active_runs':
      return 'Dừng khẩn cấp mọi phiên tưới/đèn đang chạy & hoàn trả chế độ AUTO';
    case 'create_schedule':
      return `Tạo lịch "${args.label}": ${args.targetDevice === 'PUMP' ? 'Máy bơm' : 'Đèn'} lúc ${args.startTime} (${args.durationMinutes} phút)`;
    case 'toggle_schedule':
      return `${args.enabled ? 'Bật' : 'Tắt'} lịch hẹn #${args.scheduleId}`;
    case 'delete_schedule':
      return `Xóa lịch hẹn #${args.scheduleId}`;
    case 'apply_crop_profile':
      return `Áp dụng hồ sơ cây trồng "${args.cropSlugOrId}" & đồng bộ ngưỡng xuống ESP32`;
    case 'update_soil_threshold':
      return `Đổi ngưỡng bật bơm độ ẩm đất thành ${args.soilThreshold}%`;
    default:
      return `${tool}`;
  }
}

function parseJsonSafe(str, fallback) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export class AiAgentService {
  constructor({
    db,
    aiGatewayService,
    agronomyService,
    weatherService,
    scheduleService,
    settingsService,
    telemetryService,
    eventService,
    auditService = null,
    sseHub = null,
  }) {
    this.db = db;
    this.aiGatewayService = aiGatewayService;
    this.agronomyService = agronomyService;
    this.weatherService = weatherService;
    this.scheduleService = scheduleService;
    this.settingsService = settingsService;
    this.telemetryService = telemetryService;
    this.eventService = eventService;
    this.auditService = auditService;
    this.sseHub = sseHub;
  }

  async getStatus() {
    return this.aiGatewayService.checkStatus();
  }

  async _buildGardenContext() {
    const [diag, crops, schedules, activeRuns, forecast, eventsRes, weeklySum] =
      await Promise.all([
        this.agronomyService.getDiagnostics(),
        this.agronomyService.listCrops(),
        this.scheduleService.listSchedules(),
        this.scheduleService.getActiveRuns(),
        this.weatherService.getForecast(),
        this.eventService.listEvents({ limit: 10 }),
        this.telemetryService.getSummary('7d'),
      ]);

    return {
      telemetry: diag.telemetry,
      healthScore: diag.healthScore,
      grade: diag.grade,
      vpd: diag.vpd,
      activeCrop: diag.activeCrop
        ? { id: diag.activeCrop.id, slug: diag.activeCrop.slug, name: diag.activeCrop.name }
        : null,
      availableCrops: crops.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        recommendedSoilThreshold: c.recommendedSoilThreshold,
      })),
      weather3h: {
        maxRainProbability: forecast.next3hMaxRainProbability,
        willSkipIrrigation: forecast.willSkipIrrigation,
      },
      activeRuns,
      schedules: schedules.map((s) => ({
        id: s.id,
        label: s.label,
        targetDevice: s.targetDevice,
        startTime: s.startTime,
        durationMinutes: s.durationMinutes,
        enabled: s.enabled,
      })),
      weeklySummary: weeklySum,
      recentEvents: eventsRes.events.map((e) => ({
        type: e.eventType,
        severity: e.severity,
        title: e.title,
        at: e.createdAt,
      })),
    };
  }

  _buildSystemPrompt(context) {
    return [
      'Bạn là chuyên gia nông học tư vấn cho khu vườn thông minh Smart Garden.',
      'Hãy trả lời bằng tiếng Việt ngắn gọn, tự nhiên, thân thiện và dựa trực tiếp vào số liệu cảm biến thực tế bên dưới (nhiệt độ, độ ẩm không khí, độ ẩm đất, mực nước, ánh sáng, VPD, dự báo mưa 3 giờ).',
      'Quy tắc an toàn máy bơm: Mực nước phải > 15% mới được bật bơm; nếu mực nước <= 15%, hãy nhắc người dùng châm thêm nước trước khi tưới.',
      'Nếu người dùng gửi kèm ảnh chụp lá cây, hãy chẩn đoán tình trạng lá trên ảnh kết hợp đối chiếu với nhiệt độ, độ ẩm và VPD hiện tại của vườn.',
      'Không cần bàn về việc bạn có kết nối trực tiếp tới ESP32 hay không — chỉ tập trung phân tích số liệu vườn và tư vấn/xác nhận phương án chăm sóc cho người dùng.',
      'Nếu bạn hỗ trợ xuất JSON cấu trúc, có thể trả về: {"reply":"<Câu trả lời tiếng Việt>","actions":[{"tool":"<tên_tool>","args":{...}}]} (nếu không, chỉ cần trả lời tiếng Việt bình thường).',
      'DỮ LIỆU VƯỜN HIỆN TẠI (REALTIME JSON):',
      JSON.stringify(context),
    ].join('\n');
  }

  _runLocalFallbackAgent(userMessage, context, hasImage = false) {
    const norm = stripVietnamese(userMessage);
    const actions = [];
    const notes = [];

    // 1. Detect stop / emergency off
    if (/\b(dung|tat bom|ngung tuoi|stop)\b/.test(norm)) {
      actions.push({ tool: 'stop_active_runs', args: {} });
      notes.push('dừng khẩn cấp các phiên đang chạy và hoàn trả chế độ AUTO');
    }

    // 2. Detect quick irrigation / lighting with duration in minutes
    if (/\b(tuoi|bat bom|bom nuoc)\b/.test(norm) && !/\b(dung|tat|ngung)\b/.test(norm)) {
      const minMatch = norm.match(/(\d{1,2})\s*(phut|p\b)/);
      const mins = minMatch ? Math.max(1, Math.min(30, Number(minMatch[1]))) : 3;
      if (!/\bdat lich\b/.test(norm) || /\b(roi|sau do|ngay|mat|nhanh)\b/.test(norm)) {
        actions.push({
          tool: 'quick_run_device',
          args: {
            targetDevice: 'PUMP',
            durationMinutes: mins,
            label: `AI tưới nhanh ${mins} phút`,
          },
        });
        notes.push(`bật máy bơm tưới nhanh ${mins} phút`);
      }
    } else if (/\b(bat den|chieu den|den quang hop)\b/.test(norm)) {
      const minMatch = norm.match(/(\d{1,2})\s*(phut|p\b)/);
      const mins = minMatch ? Math.max(1, Math.min(30, Number(minMatch[1]))) : 10;
      actions.push({
        tool: 'quick_run_device',
        args: {
          targetDevice: 'GROWLIGHT',
          durationMinutes: mins,
          label: `AI bật đèn ${mins} phút`,
        },
      });
      notes.push(`bật đèn quang hợp ${mins} phút`);
    }

    // 3. Detect schedule creation ("đặt lịch 6h sáng", "hẹn giờ 17:30")
    if (/\b(dat lich|hen gio|len lich)\b/.test(norm)) {
      const timeMatch = norm.match(/(\d{1,2})\s*(?:h|:)\s*(\d{2})?/);
      if (timeMatch) {
        let hh = Number(timeMatch[1]);
        const mm = timeMatch[2] ? Number(timeMatch[2]) : 0;
        if (/\b(chieu|toi)\b/.test(norm) && hh < 12) hh += 12;
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
          const startTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
          const isLight = /\bden\b/.test(norm) && !/\btuoi\b/.test(norm);
          actions.push({
            tool: 'create_schedule',
            args: {
              label: isLight ? `Bật đèn ${startTime} (AI)` : `Tưới tự động ${startTime} (AI)`,
              targetDevice: isLight ? 'GROWLIGHT' : 'PUMP',
              startTime,
              durationMinutes: 5,
              daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
              weatherGuardEnabled: !isLight,
            },
          });
          notes.push(`tạo lịch hẹn lúc ${startTime}`);
        }
      }
    }

    // 4. Detect crop profile switch ("dâu tây", "sen đá", "cà chua", "rau cải", "hoa lan")
    const cropKeywords = [
      { keys: ['dau tay', 'strawberry'], slug: 'strawberry', label: 'Dâu tây' },
      { keys: ['sen da', 'xuong rong', 'succulent'], slug: 'succulent', label: 'Sen đá & Xương rồng' },
      { keys: ['ca chua', 'tomato'], slug: 'cherry-tomato', label: 'Cà chua bi' },
      { keys: ['rau cai', 'xa lach', 'rau', 'leafy'], slug: 'leafy-greens', label: 'Rau cải & Xà lách' },
      { keys: ['hoa lan', 'lan ho diep', 'orchid'], slug: 'orchid', label: 'Hoa lan Hồ Điệp' },
    ];
    for (const c of cropKeywords) {
      if (c.keys.some((k) => norm.includes(k))) {
        actions.push({
          tool: 'apply_crop_profile',
          args: { cropSlugOrId: c.slug },
        });
        notes.push(`chuyển cấu hình sang hồ sơ ${c.label}`);
        break;
      }
    }

    // 5. Detect threshold adjustment ("đổi ngưỡng 40%")
    const threshMatch = norm.match(/nguong[^\d]{0,15}(\d{1,3})/);
    if (threshMatch) {
      const val = Number(threshMatch[1]);
      if (val >= 0 && val <= 100) {
        actions.push({
          tool: 'update_soil_threshold',
          args: { soilThreshold: val },
        });
        notes.push(`cập nhật ngưỡng độ ẩm đất thành ${val}%`);
      }
    }

    if (actions.length > 0) {
      return {
        reply: `Đã hiểu yêu cầu của bạn (chế độ dự phòng cục bộ do chưa kết nối muse2api): mình đã chuẩn bị thao tác ${notes.join(' và ')}.`,
        actions,
      };
    }

    const tel = context.telemetry;
    const weekly = context.weeklySummary;
    const imgNote = hasImage
      ? ' (Lưu ý: Hiện máy chủ muse2api chưa bật nên chưa thể phân tích ảnh Vision — hãy khởi chạy muse2api ở cổng 18610 để bật chẩn đoán ảnh).'
      : '';

    return {
      reply:
        `Báo cáo nhanh khu vườn: Điểm sức khỏe ${context.healthScore}/100 (${context.grade}), ` +
        `Nhiệt độ ${tel.temperature ?? '--'}°C, Ẩm KK ${tel.humidity ?? '--'}%, Ẩm đất ${tel.soil ?? '--'}%, ` +
        `Mực nước ${tel.waterLevel ?? '--'}%, VPD ${context.vpd?.vpdKpa ?? '--'} kPa. ` +
        `Trong 7 ngày qua ghi nhận ${weekly?.events?.waterLockCount ?? 0} lần khóa cạn nước và ${weekly?.events?.pumpActivations ?? 0} lượt bật bơm.${imgNote}`,
      actions: [],
    };
  }

  _validateActions(rawActions = []) {
    const valid = [];
    const rejected = [];

    for (const item of rawActions) {
      const schema = TOOL_SCHEMAS[item.tool];
      if (!schema) {
        rejected.push({ tool: item.tool, reason: 'Tool không nằm trong danh sách cho phép.' });
        continue;
      }
      const parsed = schema.safeParse(item.args || {});
      if (!parsed.success) {
        rejected.push({
          tool: item.tool,
          reason: parsed.error.issues[0]?.message || 'Tham số không hợp lệ.',
        });
        continue;
      }
      valid.push({
        tool: item.tool,
        args: parsed.data,
        summary: describeToolAction(item.tool, parsed.data),
        mutating: MUTATING_TOOLS.has(item.tool),
      });
    }

    return { valid, rejected };
  }

  async _resolveCropId(cropSlugOrId) {
    const crops = await this.agronomyService.listCrops();
    if (typeof cropSlugOrId === 'number') {
      const byId = crops.find((c) => Number(c.id) === cropSlugOrId);
      if (byId) return byId.id;
    }
    const query = stripVietnamese(cropSlugOrId);
    const matched = crops.find(
      (c) =>
        stripVietnamese(c.slug) === query ||
        stripVietnamese(c.name).includes(query) ||
        String(c.id) === String(cropSlugOrId)
    );
    if (!matched) {
      throw new AppError(
        404,
        `Không tìm thấy hồ sơ cây trồng "${cropSlugOrId}".`,
        'CROP_NOT_FOUND'
      );
    }
    return matched.id;
  }

  async _executeSingleTool(actor, action, ipAddress = '') {
    const { tool, args } = action;
    try {
      switch (tool) {
        case 'quick_run_device': {
          const res = await this.scheduleService.quickRun(actor, args, ipAddress);
          return {
            tool,
            ok: true,
            summary: action.summary,
            detail: `Đã bật ${args.targetDevice === 'PUMP' ? 'Máy bơm' : 'Đèn'} trong ${args.durationMinutes} phút.`,
            data: res,
          };
        }
        case 'stop_active_runs': {
          const res = await this.scheduleService.stopAllActiveRuns(actor, ipAddress);
          return {
            tool,
            ok: true,
            summary: action.summary,
            detail: `Đã dừng ${res.stopped} phiên đang chạy và khôi phục AUTO.`,
            data: res,
          };
        }
        case 'create_schedule': {
          const sch = await this.scheduleService.createSchedule(actor, args, ipAddress);
          return {
            tool,
            ok: true,
            summary: action.summary,
            detail: `Đã lưu lịch "${sch.label}" lúc ${sch.startTime}.`,
            data: sch,
          };
        }
        case 'toggle_schedule': {
          const sch = await this.scheduleService.updateSchedule(
            args.scheduleId,
            { enabled: args.enabled },
            actor,
            ipAddress
          );
          return {
            tool,
            ok: true,
            summary: action.summary,
            detail: `Lịch #${sch.id} đã chuyển sang ${sch.enabled ? 'BẬT' : 'TẮT'}.`,
            data: sch,
          };
        }
        case 'delete_schedule': {
          await this.scheduleService.deleteSchedule(args.scheduleId, actor, ipAddress);
          return {
            tool,
            ok: true,
            summary: action.summary,
            detail: `Đã xóa lịch #${args.scheduleId}.`,
          };
        }
        case 'apply_crop_profile': {
          const cropId = await this._resolveCropId(args.cropSlugOrId);
          const res = await this.agronomyService.applyCrop(actor, cropId, ipAddress);
          return {
            tool,
            ok: true,
            summary: action.summary,
            detail: `Đã áp dụng hồ sơ ${res.crop.name} (ngưỡng tưới ${res.settings.soilThreshold}%).`,
            data: res,
          };
        }
        case 'update_soil_threshold': {
          const res = await this.settingsService.updateSettings(
            { soilThreshold: args.soilThreshold },
            actor,
            ipAddress
          );
          return {
            tool,
            ok: true,
            summary: action.summary,
            detail: `Đã cập nhật ngưỡng độ ẩm đất thành ${res.settings.soilThreshold}%.`,
            data: res,
          };
        }
        default:
          return {
            tool,
            ok: false,
            summary: action.summary,
            error: 'Tool không hỗ trợ thực thi trực tiếp.',
          };
      }
    } catch (err) {
      return {
        tool,
        ok: false,
        summary: action.summary,
        error: err?.message || 'Thực thi thao tác thất bại.',
      };
    }
  }

  async getHistory({ userId, channel = 'app', limit = 30 }) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));
    const rows = await this.db.all(
      `SELECT * FROM ai_chat_messages
       WHERE user_id = ? AND channel = ?
       ORDER BY id DESC
       LIMIT ?`,
      [userId, channel, safeLimit]
    );

    const messages = [];
    for (const r of rows.reverse()) {
      const actionMeta = parseJsonSafe(r.actions_json, null);
      let pendingAction = null;
      if (actionMeta?.token) {
        const pa = await this.db.get(
          'SELECT * FROM ai_pending_actions WHERE token = ?',
          [actionMeta.token]
        );
        if (pa) {
          pendingAction = {
            id: pa.id,
            token: pa.token,
            status: pa.status,
            expiresAt: pa.expires_at,
            actions: parseJsonSafe(pa.tool_calls_json, []),
            results: parseJsonSafe(pa.result_json, []),
          };
        }
      }
      messages.push({
        id: r.id,
        role: r.role,
        content: r.content,
        modelUsed: r.model_used,
        pendingAction,
        createdAt: r.created_at,
      });
    }

    return messages;
  }

  async clearHistory({ userId, channel = 'app' }) {
    await this.db.run(
      'DELETE FROM ai_chat_messages WHERE user_id = ? AND channel = ?',
      [userId, channel]
    );
    return { cleared: true };
  }

  async chat({
    actor,
    message,
    channel = 'app',
    autoExecute = false,
    imageBase64 = null,
    ipAddress = '',
  }) {
    const userId = actor?.id ?? null;
    const isAdmin = actor?.role === 'admin';
    const context = await this._buildGardenContext();

    // Load last 6 turns for multi-turn continuity
    const recentRows =
      userId !== null
        ? await this.db.all(
            `SELECT role, content FROM ai_chat_messages
             WHERE user_id = ? AND channel = ?
             ORDER BY id DESC LIMIT 6`,
            [userId, channel]
          )
        : [];

    const userContent = imageBase64
      ? [
          { type: 'text', text: message },
          {
            type: 'image_url',
            image_url: {
              url: imageBase64.startsWith('data:')
                ? imageBase64
                : `data:image/jpeg;base64,${imageBase64}`,
            },
          },
        ]
      : message;

    const llmMessages = [
      { role: 'system', content: this._buildSystemPrompt(context) },
      ...recentRows.reverse().map((r) => ({ role: r.role, content: r.content })),
      { role: 'user', content: userContent },
    ];

    const gwRes = await this.aiGatewayService.completeChat({
      messages: llmMessages,
      tools: OPENAI_TOOL_DEFINITIONS,
    });

    let modelUsed = 'local-agronomy-fallback';
    let parsed;

    if (gwRes.ok) {
      modelUsed = gwRes.modelUsed;
      parsed = gwRes.parsed;
      if ((!parsed.actions || parsed.actions.length === 0) && !imageBase64) {
        const inferred = this._runLocalFallbackAgent(message, context, false);
        const waterLevel = context?.telemetry?.waterLevel;
        const safeInferred = inferred.actions.filter((a) => {
          if (
            a.tool === 'quick_run_device' &&
            a.args?.targetDevice === 'PUMP' &&
            waterLevel !== null &&
            waterLevel !== undefined &&
            Number(waterLevel) <= 15
          ) {
            return false;
          }
          return true;
        });
        if (safeInferred.length > 0) {
          parsed = {
            reply: parsed.reply,
            actions: safeInferred,
          };
        }
      }
    } else {
      parsed = this._runLocalFallbackAgent(message, context, Boolean(imageBase64));
    }

    const { valid, rejected } = this._validateActions(parsed.actions);
    const executableActions = valid.filter((a) => a.mutating);

    let replyText = parsed.reply;
    let pendingAction = null;

    if (executableActions.length > 0) {
      if (!isAdmin) {
        replyText = `${replyText}\n\n🔒 Lưu ý: Tài khoản VIEWER chỉ có quyền xem/hỏi đáp; cần quyền ADMIN để thực thi lệnh điều khiển phần cứng.`;
      } else {
        const token = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

        const inserted = await this.db.run(
          `INSERT INTO ai_pending_actions (
            token, user_id, channel, tool_calls_json, status, result_json, expires_at, created_at
          ) VALUES (?, ?, ?, ?, 'pending', '[]', ?, ?)
          RETURNING *`,
          [
            token,
            userId,
            channel,
            JSON.stringify(executableActions),
            expiresAt,
            now.toISOString(),
          ]
        );

        pendingAction = {
          id: inserted.row.id,
          token,
          status: 'pending',
          expiresAt,
          actions: executableActions,
          results: [],
        };

        if (autoExecute) {
          const execRes = await this.executePendingAction(actor, token, ipAddress);
          pendingAction = {
            ...pendingAction,
            status: execRes.status,
            results: execRes.results,
          };
        }
      }
    }

    const nowIso = new Date().toISOString();
    if (userId !== null) {
      await this.db.run(
        `INSERT INTO ai_chat_messages (user_id, channel, role, content, actions_json, model_used, created_at)
         VALUES (?, ?, 'user', ?, '{}', '', ?)`,
        [userId, channel, imageBase64 ? `${message} [Kèm ảnh]` : message, nowIso]
      );
      await this.db.run(
        `INSERT INTO ai_chat_messages (user_id, channel, role, content, actions_json, model_used, created_at)
         VALUES (?, ?, 'assistant', ?, ?, ?, ?)`,
        [
          userId,
          channel,
          replyText,
          JSON.stringify(pendingAction ? { token: pendingAction.token } : {}),
          modelUsed,
          nowIso,
        ]
      );
    }

    return {
      reply: replyText,
      modelUsed,
      pendingAction,
      rejectedTools: rejected,
    };
  }

  async executePendingAction(actor, tokenOrId, ipAddress = '') {
    const row = await this.db.get(
      'SELECT * FROM ai_pending_actions WHERE token = ?',
      [String(tokenOrId)]
    );
    if (!row) {
      throw new AppError(
        404,
        'Không tìm thấy thẻ hành động AI yêu cầu.',
        'AI_ACTION_NOT_FOUND'
      );
    }

    if (row.status !== 'pending') {
      throw new AppError(
        409,
        `Thẻ hành động này đã ở trạng thái "${row.status}", không thể thực thi lại.`,
        'AI_ACTION_ALREADY_PROCESSED'
      );
    }

    if (Date.parse(row.expires_at) <= Date.now()) {
      await this.db.run(
        "UPDATE ai_pending_actions SET status = 'expired' WHERE id = ?",
        [row.id]
      );
      throw new AppError(
        410,
        'Thẻ hành động AI đã quá hạn xác nhận (15 phút). Vui lòng yêu cầu lại.',
        'AI_ACTION_EXPIRED'
      );
    }

    const actions = parseJsonSafe(row.tool_calls_json, []);
    const results = [];

    for (const action of actions) {
      const r = await this._executeSingleTool(actor, action, ipAddress);
      results.push(r);
    }

    await this.db.run(
      "UPDATE ai_pending_actions SET status = 'executed', result_json = ? WHERE id = ?",
      [JSON.stringify(results), row.id]
    );

    await this.auditService?.record({
      userId: actor?.id ?? null,
      actorEmail: actor?.email || 'ai-agent',
      action: 'AI_ACTION_EXECUTED',
      targetType: 'AI_PENDING_ACTION',
      targetId: row.token,
      metadata: {
        channel: row.channel,
        tools: actions.map((a) => a.tool),
        successCount: results.filter((r) => r.ok).length,
      },
      ipAddress,
    });

    this.sseHub?.broadcast('ai.action.executed', {
      token: row.token,
      results,
    });

    return {
      token: row.token,
      status: 'executed',
      results,
    };
  }

  async cancelPendingAction(actor, tokenOrId, ipAddress = '') {
    const row = await this.db.get(
      'SELECT * FROM ai_pending_actions WHERE token = ?',
      [String(tokenOrId)]
    );
    if (!row) {
      throw new AppError(
        404,
        'Không tìm thấy thẻ hành động AI yêu cầu.',
        'AI_ACTION_NOT_FOUND'
      );
    }

    if (row.status !== 'pending') {
      throw new AppError(
        409,
        `Thẻ hành động đã ở trạng thái "${row.status}".`,
        'AI_ACTION_ALREADY_PROCESSED'
      );
    }

    await this.db.run(
      "UPDATE ai_pending_actions SET status = 'cancelled' WHERE id = ?",
      [row.id]
    );

    await this.auditService?.record({
      userId: actor?.id ?? null,
      actorEmail: actor?.email || 'ai-agent',
      action: 'AI_ACTION_CANCELLED',
      targetType: 'AI_PENDING_ACTION',
      targetId: row.token,
      ipAddress,
    });

    return { token: row.token, status: 'cancelled' };
  }
}
