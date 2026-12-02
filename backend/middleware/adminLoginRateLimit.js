import { isConfiguredAdminEmail } from '../utils/adminAuth.js';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const failuresByIp = new Map();

const adminLoginRateLimit = (req, res, next) => {
  if (!isConfiguredAdminEmail(req.body?.email)) return next();

  const key = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  let state = failuresByIp.get(key);
  if (!state || state.resetAt <= now) {
    state = { count: 0, resetAt: now + WINDOW_MS };
    failuresByIp.set(key, state);
  }
  if (state.count >= MAX_FAILURES) {
    return res.status(429).json({ success: false, error: 'Too many administrator login attempts. Try again later.', statusCode: 429 });
  }

  res.once('finish', () => {
    if (res.statusCode === 401) state.count += 1;
    if (res.statusCode < 400) failuresByIp.delete(key);
  });
  return next();
};

export default adminLoginRateLimit;
