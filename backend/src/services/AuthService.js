import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AppError } from '../middlewares/errorHandler.js';

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function toPublicUser(row) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    isActive: Number(row.is_active ?? 1) === 1,
    createdAt: row.created_at,
  };
}

export class AuthService {
  constructor({ db, config, auditService = null }) {
    this.db = db;
    this.config = config;
    this.auditService = auditService;
  }

  async register({ email, password, fullName }, ipAddress = '') {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await this.db.get('SELECT id FROM users WHERE email = ?', [
      normalizedEmail,
    ]);
    if (existing) {
      throw new AppError(409, 'Email này đã được đăng ký.', 'EMAIL_EXISTS');
    }

    const countRow = await this.db.get('SELECT COUNT(*) AS total FROM users');
    const totalUsers = Number(countRow?.total ?? 0);
    const assignedRole = totalUsers === 0 ? 'admin' : 'viewer';

    const passwordHash = await bcrypt.hash(password, 10);
    const createdAt = new Date().toISOString();

    const insertRes = await this.db.run(
      `INSERT INTO users (email, password_hash, full_name, role, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)
       RETURNING id, email, full_name, role, is_active, created_at`,
      [normalizedEmail, passwordHash, fullName.trim(), assignedRole, createdAt]
    );

    const user = toPublicUser(insertRes.row);
    const tokens = await this._issueTokenPair(user);

    await this.auditService?.record({
      userId: user.id,
      actorEmail: user.email,
      action: 'USER_REGISTERED',
      targetType: 'USER',
      targetId: user.id,
      metadata: { role: user.role },
      ipAddress,
    });

    return { user, ...tokens };
  }

  async login({ email, password }, ipAddress = '') {
    const normalizedEmail = email.trim().toLowerCase();
    const row = await this.db.get('SELECT * FROM users WHERE email = ?', [
      normalizedEmail,
    ]);
    if (!row) {
      throw new AppError(
        401,
        'Email hoặc mật khẩu không chính xác.',
        'INVALID_CREDENTIALS'
      );
    }

    if (Number(row.is_active ?? 1) !== 1) {
      throw new AppError(
        403,
        'Tài khoản này đã bị vô hiệu hóa bởi quản trị viên.',
        'ACCOUNT_DISABLED'
      );
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      throw new AppError(
        401,
        'Email hoặc mật khẩu không chính xác.',
        'INVALID_CREDENTIALS'
      );
    }

    const user = toPublicUser(row);
    const tokens = await this._issueTokenPair(user);

    await this.auditService?.record({
      userId: user.id,
      actorEmail: user.email,
      action: 'USER_LOGIN',
      targetType: 'USER',
      targetId: user.id,
      ipAddress,
    });

    return { user, ...tokens };
  }

  verifyAccessToken(token) {
    try {
      const payload = jwt.verify(token, this.config.jwtAccessSecret, {
        algorithms: ['HS256'],
      });
      if (payload.tokenType !== 'access') {
        throw new AppError(401, 'Loại token không hợp lệ.', 'INVALID_TOKEN');
      }
      return {
        id: payload.sub,
        email: payload.email,
        role: payload.role,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        401,
        'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
        'INVALID_TOKEN'
      );
    }
  }

  async getActiveUserById(userId) {
    const row = await this.db.get(
      'SELECT id, email, full_name, role, is_active, created_at FROM users WHERE id = ?',
      [userId]
    );
    if (!row) {
      throw new AppError(401, 'Tài khoản không tồn tại.', 'USER_NOT_FOUND');
    }
    if (Number(row.is_active ?? 1) !== 1) {
      throw new AppError(
        403,
        'Tài khoản đã bị khóa quyền truy cập.',
        'ACCOUNT_DISABLED'
      );
    }
    return toPublicUser(row);
  }

  async getUserById(userId) {
    return this.getActiveUserById(userId);
  }

  async refresh(rawRefreshToken, ipAddress = '') {
    let payload;
    try {
      payload = jwt.verify(rawRefreshToken, this.config.jwtRefreshSecret, {
        algorithms: ['HS256'],
      });
    } catch {
      throw new AppError(
        401,
        'Refresh token không hợp lệ hoặc đã hết hạn.',
        'INVALID_REFRESH_TOKEN'
      );
    }

    if (payload.tokenType !== 'refresh') {
      throw new AppError(
        401,
        'Loại token không hợp lệ.',
        'INVALID_REFRESH_TOKEN'
      );
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await this.db.get(
      'SELECT * FROM refresh_tokens WHERE token_hash = ?',
      [tokenHash]
    );

    if (!stored) {
      throw new AppError(
        401,
        'Refresh token không tồn tại.',
        'INVALID_REFRESH_TOKEN'
      );
    }

    // RFC 6819 Refresh Token Reuse Detection:
    // If an already-rotated token is replayed, revoke the ENTIRE token family immediately!
    if (Number(stored.revoked) === 1) {
      if (stored.family_id) {
        await this.db.run(
          'UPDATE refresh_tokens SET revoked = 1 WHERE family_id = ?',
          [stored.family_id]
        );
      } else {
        await this.db.run(
          'UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?',
          [stored.user_id]
        );
      }

      await this.auditService?.record({
        userId: stored.user_id,
        actorEmail: 'security-monitor',
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        targetType: 'TOKEN_FAMILY',
        targetId: stored.family_id || stored.user_id,
        ipAddress,
      });

      throw new AppError(
        401,
        'Phát hiện tái sử dụng Refresh Token — toàn bộ phiên đăng nhập đã bị thu hồi để bảo vệ tài khoản.',
        'REFRESH_TOKEN_REUSE_DETECTED'
      );
    }

    if (new Date(stored.expires_at).getTime() <= Date.now()) {
      throw new AppError(
        401,
        'Refresh token đã hết hạn.',
        'EXPIRED_REFRESH_TOKEN'
      );
    }

    await this.db.run('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?', [
      stored.id,
    ]);

    const user = await this.getActiveUserById(stored.user_id);
    const tokens = await this._issueTokenPair(user, stored.family_id);
    return { user, ...tokens };
  }

  async logout(rawRefreshToken, actor = null, ipAddress = '') {
    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      await this.db.run(
        'UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?',
        [tokenHash]
      );
    }

    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'USER_LOGOUT',
        targetType: 'USER',
        targetId: actor.id,
        ipAddress,
      });
    }

    return { loggedOut: true };
  }

  async changePassword(
    userId,
    { currentPassword, newPassword },
    ipAddress = ''
  ) {
    const row = await this.db.get('SELECT * FROM users WHERE id = ?', [userId]);
    if (!row) {
      throw new AppError(404, 'Không tìm thấy tài khoản.', 'USER_NOT_FOUND');
    }

    const valid = await bcrypt.compare(currentPassword, row.password_hash);
    if (!valid) {
      throw new AppError(
        400,
        'Mật khẩu hiện tại không chính xác.',
        'WRONG_CURRENT_PASSWORD'
      );
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await this.db.run('UPDATE users SET password_hash = ? WHERE id = ?', [
      nextHash,
      userId,
    ]);

    // Revoke all previous refresh tokens across all devices
    await this.db.run(
      'UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?',
      [userId]
    );

    const user = toPublicUser(row);
    const tokens = await this._issueTokenPair(user);

    await this.auditService?.record({
      userId: user.id,
      actorEmail: user.email,
      action: 'PASSWORD_CHANGED',
      targetType: 'USER',
      targetId: user.id,
      ipAddress,
    });

    return { user, ...tokens };
  }

  async listUsers() {
    const rows = await this.db.all(
      'SELECT id, email, full_name, role, is_active, created_at FROM users ORDER BY id ASC'
    );
    return rows.map(toPublicUser);
  }

  async updateUser(adminActor, targetUserId, patch, ipAddress = '') {
    const target = await this.db.get(
      'SELECT id, email, full_name, role, is_active, created_at FROM users WHERE id = ?',
      [targetUserId]
    );
    if (!target) {
      throw new AppError(404, 'Không tìm thấy người dùng.', 'USER_NOT_FOUND');
    }

    if (Number(adminActor.id) === Number(targetUserId)) {
      if (
        (patch.isActive !== undefined && patch.isActive === false) ||
        (patch.role !== undefined && patch.role !== 'admin')
      ) {
        throw new AppError(
          400,
          'Quản trị viên không thể tự khóa hoặc tự hạ quyền tài khoản của chính mình.',
          'SELF_LOCK_FORBIDDEN'
        );
      }
    }

    const nextRole = patch.role ?? target.role;
    const nextActive =
      patch.isActive !== undefined
        ? patch.isActive
          ? 1
          : 0
        : Number(target.is_active ?? 1);

    const updated = await this.db.run(
      `UPDATE users SET role = ?, is_active = ? WHERE id = ?
       RETURNING id, email, full_name, role, is_active, created_at`,
      [nextRole, nextActive, targetUserId]
    );

    if (nextActive === 0) {
      await this.db.run(
        'UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?',
        [targetUserId]
      );
    }

    await this.auditService?.record({
      userId: adminActor.id,
      actorEmail: adminActor.email,
      action: 'USER_UPDATED',
      targetType: 'USER',
      targetId: targetUserId,
      metadata: { role: nextRole, isActive: Boolean(nextActive) },
      ipAddress,
    });

    return toPublicUser(updated.row);
  }

  async _issueTokenPair(user, existingFamilyId = '') {
    const familyId = existingFamilyId || crypto.randomUUID();

    const accessToken = jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        tokenType: 'access',
      },
      this.config.jwtAccessSecret,
      {
        algorithm: 'HS256',
        expiresIn: this.config.jwtAccessExpiresIn,
      }
    );

    const refreshToken = jwt.sign(
      {
        sub: user.id,
        jti: crypto.randomUUID(),
        fam: familyId,
        tokenType: 'refresh',
      },
      this.config.jwtRefreshSecret,
      {
        algorithm: 'HS256',
        expiresIn: `${this.config.jwtRefreshDays}d`,
      }
    );

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.config.jwtRefreshDays * 24 * 60 * 60 * 1000
    ).toISOString();

    await this.db.run(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, revoked, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [user.id, hashToken(refreshToken), familyId, expiresAt, now.toISOString()]
    );

    return { accessToken, refreshToken };
  }
}
