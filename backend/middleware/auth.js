
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const activityUpdates = new Map();
const ACTIVITY_UPDATE_INTERVAL_MS = 60 * 1000;

const protect = async (req, res, next) => {
    const authorization = req.headers.authorization || '';
    const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
    if (!tokenMatch) {
        return res.status(401).json({
            success: false,
            error: 'Not authorized, no token',
            statusCode: 401
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(tokenMatch[1], process.env.JWT_SECRET);
    } catch (error) {
        const message = error.name === 'TokenExpiredError'
            ? 'Token has expired'
            : 'Not authorized, token failed';
        return res.status(401).json({
            success: false,
            error: message,
            statusCode: 401
        });
    }

    if (decoded.tokenType === 'admin') {
        return res.status(403).json({
            success: false,
            error: 'Admin tokens cannot access student routes',
            statusCode: 403
        });
    }

    try {
        req.user = await User.findById(decoded.id).select('-password');
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: 'User not found',
                statusCode: 401
            });
        }
        if (req.user.isBlocked) {
            return res.status(403).json({
                success: false,
                error: 'This account has been blocked',
                statusCode: 403
            });
        }

        const now = Date.now();
        const userKey = String(req.user._id);
        if (now - (activityUpdates.get(userKey) || 0) >= ACTIVITY_UPDATE_INTERVAL_MS) {
            activityUpdates.set(userKey, now);
            req.user.lastActiveAt = new Date(now);
            User.updateOne({ _id: req.user._id, isBlocked: false }, { $set: { lastActiveAt: req.user.lastActiveAt } })
                .catch((activityError) => console.warn('Could not update user activity:', activityError.message));
        }
        return next();
    } catch (error) {
        return next(error);
    }
};

export default protect;
