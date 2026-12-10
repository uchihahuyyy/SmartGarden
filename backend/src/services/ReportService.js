import { calculateVpdKpa } from './AgronomyService.js';

const RANGE_MS = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

// Neutralize OWASP CSV Formula Injection (=, +, -, @) while keeping plain negative numbers intact
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = String(value);
  if (/^[=+\-@]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function buildCsv(headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export class ReportService {
  constructor({ db }) {
    this.db = db;
  }

  async exportTelemetryCsv(range = '24h') {
    const windowMs = RANGE_MS[range] || RANGE_MS['24h'];
    const sinceIso = new Date(Date.now() - windowMs).toISOString();

    const rows = await this.db.all(
      `SELECT * FROM telemetry_logs
       WHERE recorded_at >= ?
       ORDER BY recorded_at DESC
       LIMIT 5000`,
      [sinceIso]
    );

    const headers = [
      'Thời gian (ISO)',
      'Nhiệt độ (°C)',
      'Độ ẩm KK (%)',
      'Độ ẩm đất (%)',
      'Mực nước (%)',
      'Ánh sáng (%)',
      'VPD (kPa)',
      'Đánh giá VPD',
    ];

    const dataRows = rows.map((r) => {
      const vpd = calculateVpdKpa(r.temperature, r.humidity);
      return [
        r.recorded_at,
        r.temperature,
        r.humidity,
        r.soil,
        r.water_level,
        r.light,
        vpd.vpdKpa ?? '',
        vpd.zone,
      ];
    });

    return buildCsv(headers, dataRows);
  }

  async exportEventsCsv(range = '7d') {
    const windowMs = RANGE_MS[range] || RANGE_MS['7d'];
    const sinceIso = new Date(Date.now() - windowMs).toISOString();

    const rows = await this.db.all(
      `SELECT * FROM device_events
       WHERE created_at >= ?
       ORDER BY id DESC
       LIMIT 5000`,
      [sinceIso]
    );

    const headers = [
      'ID',
      'Thời gian (ISO)',
      'Mã sự kiện',
      'Mức độ',
      'Tiêu đề',
      'Nội dung chi tiết',
      'Nguồn',
      'Đã đẩy cảnh báo',
    ];

    const dataRows = rows.map((r) => [
      r.id,
      r.created_at,
      r.event_type,
      r.severity,
      r.title,
      r.message,
      r.source,
      Number(r.notified) === 1 ? 'Có' : 'Không',
    ]);

    return buildCsv(headers, dataRows);
  }
}
