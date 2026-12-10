import { AppError } from './errorHandler.js';

export function createAuthMiddlewares(authService) {
  async function requireAuth(req, _res, next) {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return next(
        new AppError(401, 'Yêu cầu đăng nhập để truy cập.', 'AUTH_REQUIRED')
      );
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      return next(
        new AppError(401, 'Thiếu mã xác thực Bearer token.', 'AUTH_REQUIRED')
      );
    }
    try {
      const claims = authService.verifyAccessToken(token);
      const liveUser = await authService.getActiveUserById(claims.id);
      req.auth = {
        id: liveUser.id,
        email: liveUser.email,
        role: liveUser.role,
      };
      return next();
    } catch (err) {
      return next(err);
    }
  }

  function requireAdmin(req, _res, next) {
    if (!req.auth || req.auth.role !== 'admin') {
      return next(
        new AppError(
          403,
          'Chỉ quản trị viên (admin) mới có quyền thực hiện thao tác này.',
          'FORBIDDEN'
        )
      );
    }
    return next();
  }

  return { requireAuth, requireAdmin };
}
