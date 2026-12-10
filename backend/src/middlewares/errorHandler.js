export class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      ok: false,
      code: err.code,
      error: err.message,
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      ok: false,
      code: 'INVALID_JSON',
      error: 'Dữ liệu JSON gửi lên không hợp lệ.',
    });
  }

  return res.status(500).json({
    ok: false,
    code: 'INTERNAL_ERROR',
    error: 'Lỗi máy chủ nội bộ.',
  });
}
