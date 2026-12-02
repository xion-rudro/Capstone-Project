import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const ADMIN_ISSUER = 'ai-learning-assistant';
const ADMIN_AUDIENCE = 'ai-learning-assistant-admin';

export const isAdminConfigured = () => Boolean(
  process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD_HASH?.trim()
);

export const isConfiguredAdminEmail = (email) => Boolean(
  process.env.ADMIN_EMAIL?.trim() &&
  String(email || '').trim().toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase()
);

export const verifyAdminPassword = async (password) => {
  if (!isAdminConfigured() || typeof password !== 'string') return false;
  try {
    return await bcrypt.compare(password, process.env.ADMIN_PASSWORD_HASH.trim());
  } catch {
    return false;
  }
};

export const createAdminToken = (email) => jwt.sign(
  { id: 'admin', tokenType: 'admin', email },
  process.env.JWT_SECRET,
  { expiresIn: process.env.ADMIN_TOKEN_EXPIRE || '6h', issuer: ADMIN_ISSUER, audience: ADMIN_AUDIENCE }
);

export const verifyAdminToken = (token) => jwt.verify(token, process.env.JWT_SECRET, {
  issuer: ADMIN_ISSUER,
  audience: ADMIN_AUDIENCE,
});
