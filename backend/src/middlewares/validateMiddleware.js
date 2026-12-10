import { AppError } from './errorHandler.js';

export function validateBody(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return next(
        new AppError(
          400,
          firstIssue?.message || 'Dữ liệu đầu vào không hợp lệ.',
          'VALIDATION_ERROR'
        )
      );
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return next(
        new AppError(
          400,
          firstIssue?.message || 'Tham số truy vấn không hợp lệ.',
          'VALIDATION_ERROR'
        )
      );
    }
    req.validatedQuery = parsed.data;
    return next();
  };
}
