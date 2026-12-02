import { verifyAdminToken } from '../utils/adminAuth.js';

const protectAdmin = (req, res, next) => {
  const authorization = req.headers.authorization || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    return res.status(401).json({ success: false, error: 'Administrator login required', statusCode: 401 });
  }

  try {
    const decoded = verifyAdminToken(tokenMatch[1]);
    if (decoded.tokenType !== 'admin' || decoded.id !== 'admin') {
      return res.status(403).json({ success: false, error: 'Administrator access required', statusCode: 403 });
    }
    req.admin = { email: decoded.email };
    return next();
  } catch {
    return res.status(401).json({ success: false, error: 'Administrator session is invalid or expired', statusCode: 401 });
  }
};

export default protectAdmin;
