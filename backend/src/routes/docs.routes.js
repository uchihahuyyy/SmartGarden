import { Router } from 'express';

export function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Smart Garden Sidecar Backend API',
      version: '2.0.0',
      description:
        'API bổ trợ song song cho hệ thống Smart Garden IoT (ESP32 C++ OOP + EMQX Cloud + React Native): Lưu trữ chuỗi thời gian, Trí tuệ nông học VPD, Hồ sơ cây trồng, Cảnh báo đa kênh 24/7, Hẹn giờ tự động & Xuất báo cáo CSV.',
    },
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    paths: {
      '/api/v1/health': {
        get: {
          tags: ['System'],
          summary: 'Kiểm tra trạng thái Server, SQL Database và EMQX Worker',
          responses: { 200: { description: 'Hệ thống hoạt động tốt' } },
        },
      },
      '/api/v1/metrics': {
        get: {
          tags: ['System'],
          summary: 'Số liệu vận hành chi tiết (Uptime, DB latency, MQTT gói tin, RAM)',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Metrics JSON' } },
        },
      },
      '/api/v1/stream': {
        get: {
          tags: ['Realtime SSE'],
          summary: 'Luồng Server-Sent Events đẩy tiến độ lịch tưới & cảnh báo tức thì',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'text/event-stream' } },
        },
      },
      '/api/v1/auth/register': {
        post: {
          tags: ['Auth & RBAC'],
          summary: 'Đăng ký tài khoản (Tài khoản đầu tiên nhận quyền admin)',
          responses: { 201: { description: 'Đăng ký thành công' } },
        },
      },
      '/api/v1/auth/login': {
        post: {
          tags: ['Auth & RBAC'],
          summary: 'Đăng nhập nhận cặp Access Token + Refresh Token',
          responses: { 200: { description: 'Đăng nhập thành công' } },
        },
      },
      '/api/v1/auth/refresh': {
        post: {
          tags: ['Auth & RBAC'],
          summary: 'Xoay vòng Refresh Token một lần kèm phát hiện đánh cắp (Reuse Detection)',
          responses: { 200: { description: 'Cấp cặp token mới' } },
        },
      },
      '/api/v1/auth/logout': {
        post: {
          tags: ['Auth & RBAC'],
          summary: 'Đăng xuất và thu hồi Refresh Token trong Database',
          responses: { 200: { description: 'Đã thu hồi phiên' } },
        },
      },
      '/api/v1/auth/change-password': {
        post: {
          tags: ['Auth & RBAC'],
          summary: 'Đổi mật khẩu và hủy toàn bộ phiên đăng nhập cũ',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Đổi mật khẩu thành công' } },
        },
      },
      '/api/v1/users': {
        get: {
          tags: ['Auth & RBAC'],
          summary: 'Danh sách tài khoản người dùng (Admin)',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Danh sách users' } },
        },
      },
      '/api/v1/audit-logs': {
        get: {
          tags: ['Auth & RBAC'],
          summary: 'Nhật ký kiểm toán các thao tác quản trị (Admin)',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Danh sách audit logs' } },
        },
      },
      '/api/v1/telemetry/history': {
        get: {
          tags: ['Telemetry & Agronomy'],
          summary: 'Chuỗi dữ liệu 5 cảm biến gom nhóm theo khung 1h / 24h / 7d',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Dữ liệu biểu đồ & min/avg/max' } },
        },
      },
      '/api/v1/analytics/diagnostics': {
        get: {
          tags: ['Telemetry & Agronomy'],
          summary: 'Chấm điểm sức khỏe vườn (0–100), tính chỉ số VPD (kPa) & gợi ý chăm sóc',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Báo cáo chẩn đoán nông học' } },
        },
      },
      '/api/v1/weather/forecast': {
        get: {
          tags: ['Telemetry & Agronomy'],
          summary: 'Dự báo xác suất mưa 3 giờ tới từ Open-Meteo phục vụ hoãn tưới thông minh',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Thông tin dự báo mưa' } },
        },
      },
      '/api/v1/crops': {
        get: {
          tags: ['Crops'],
          summary: 'Danh sách hồ sơ cây trồng (Rau cải, Cà chua, Dâu tây, Hoa lan, Sen đá...)',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Danh sách hồ sơ cây trồng' } },
        },
        post: {
          tags: ['Crops'],
          summary: 'Tạo hồ sơ cây trồng tùy chỉnh mới (Admin)',
          security: [{ BearerAuth: [] }],
          responses: { 201: { description: 'Đã tạo hồ sơ cây trồng' } },
        },
      },
      '/api/v1/crops/{id}/apply': {
        post: {
          tags: ['Crops'],
          summary: 'Áp dụng 1 chạm hồ sơ cây trồng & đồng bộ ngưỡng tưới xuống ESP32',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Đã áp dụng hồ sơ' } },
        },
      },
      '/api/v1/schedules': {
        get: {
          tags: ['Schedules & Quick Run'],
          summary: 'Danh sách lịch hẹn tự động',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Danh sách lịch hẹn' } },
        },
        post: {
          tags: ['Schedules & Quick Run'],
          summary: 'Tạo lịch hẹn tưới / bật đèn (hỗ trợ bỏ qua khi đất ẩm hoặc sắp mưa)',
          security: [{ BearerAuth: [] }],
          responses: { 201: { description: 'Đã tạo lịch hẹn' } },
        },
      },
      '/api/v1/schedules/quick-run': {
        post: {
          tags: ['Schedules & Quick Run'],
          summary: 'Bật tưới nhanh / bật đèn có hẹn giờ tự tắt và hoàn trả AUTO',
          security: [{ BearerAuth: [] }],
          responses: { 201: { description: 'Đã kích hoạt phiên chạy nhanh' } },
        },
      },
      '/api/v1/schedules/stop-active': {
        post: {
          tags: ['Schedules & Quick Run'],
          summary: 'Dừng khẩn cấp mọi phiên tưới đang chạy & hoàn trả chế độ AUTO',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Đã dừng khẩn cấp' } },
        },
      },
      '/api/v1/reports/telemetry.csv': {
        get: {
          tags: ['Reports & Settings'],
          summary: 'Xuất báo cáo lịch sử 5 cảm biến + VPD ra file CSV chuẩn Excel (UTF-8 BOM)',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Tệp CSV' } },
        },
      },
      '/api/v1/reports/events.csv': {
        get: {
          tags: ['Reports & Settings'],
          summary: 'Xuất biên bản sự kiện & cảnh báo an toàn ra file CSV chuẩn Excel',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Tệp CSV' } },
        },
      },
      '/api/v1/ai/status': {
        get: {
          tags: ['AI Agent (Muse Spark)'],
          summary: 'Kiểm tra kết nối muse2api (/v1/models) và chế độ AI đang hoạt động',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Trạng thái AI Gateway' } },
        },
      },
      '/api/v1/ai/chat': {
        post: {
          tags: ['AI Agent (Muse Spark)'],
          summary: 'Trò chuyện tiếng Việt tự nhiên (hỗ trợ ảnh lá cây Base64) & gọi 8 Tool điều khiển vườn',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Lời phản hồi + Action Card chờ xác nhận / đã chạy' } },
        },
      },
      '/api/v1/ai/actions/{token}/execute': {
        post: {
          tags: ['AI Agent (Muse Spark)'],
          summary: 'Xác nhận thực thi thẻ Action Card đã đề xuất (Admin + Khóa nước > 15%)',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Kết quả thực thi từng bước Tool' } },
        },
      },
      '/api/v1/ai/actions/{token}/cancel': {
        post: {
          tags: ['AI Agent (Muse Spark)'],
          summary: 'Hủy bỏ thẻ Action Card đang chờ xác nhận (Admin)',
          security: [{ BearerAuth: [] }],
          responses: { 200: { description: 'Đã hủy hành động' } },
        },
      },
    },
  };
}

export function createDocsRouter() {
  const router = Router();
  const spec = buildOpenApiSpec();

  router.get('/openapi.json', (_req, res) => {
    res.status(200).json(spec);
  });

  router.get('/docs', (_req, res) => {
    const endpointRows = Object.entries(spec.paths)
      .flatMap(([path, methods]) =>
        Object.entries(methods).map(
          ([method, meta]) => `
          <div class="ep">
            <span class="method m-${method}">${method.toUpperCase()}</span>
            <code class="path">${path}</code>
            <span class="tag">${meta.tags?.[0] || 'API'}</span>
            <p class="desc">${meta.summary || ''}</p>
          </div>`
        )
      )
      .join('\n');

    const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${spec.info.title} v${spec.info.version}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #F2F5F3; color: #0F241B; margin: 0; padding: 24px; }
    .wrap { max-width: 920px; margin: 0 auto; }
    .hero { background: #0B2B20; color: #F8FBF9; padding: 24px; border-radius: 20px; margin-bottom: 20px; }
    .hero h1 { margin: 0 0 8px; font-size: 24px; }
    .hero p { margin: 0; color: #9FB9AE; line-height: 1.5; font-size: 14px; }
    .links { margin-top: 14px; display: flex; gap: 10px; }
    .links a { color: #0B2B20; background: #6EE7B7; text-decoration: none; font-weight: 700; font-size: 13px; padding: 8px 14px; border-radius: 999px; }
    .ep { background: #FFFFFF; border: 1px solid #E1E8E4; border-radius: 14px; padding: 14px 16px; margin-bottom: 10px; }
    .method { display: inline-block; font-weight: 800; font-size: 11px; padding: 4px 9px; border-radius: 6px; margin-right: 8px; }
    .m-get { background: #E0F2FE; color: #0369A1; }
    .m-post { background: #DCFCE7; color: #15803D; }
    .m-put, .m-patch { background: #FEF3C7; color: #B45309; }
    .m-delete { background: #FEE2E2; color: #DC2626; }
    .path { font-weight: 700; font-size: 14px; color: #0B2B20; }
    .tag { float: right; font-size: 11px; font-weight: 700; color: #157347; background: #E7F6EE; padding: 3px 9px; border-radius: 999px; }
    .desc { margin: 8px 0 0; font-size: 13px; color: #4B6056; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <h1>${spec.info.title} (v${spec.info.version})</h1>
      <p>${spec.info.description}</p>
      <div class="links">
        <a href="/api/openapi.json">OpenAPI 3.1 JSON Spec</a>
        <a href="/api/v1/health">Live Health Check</a>
      </div>
    </div>
    ${endpointRows}
  </div>
</body>
</html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(html);
  });

  return router;
}
