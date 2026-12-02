
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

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

    try {
        req.user = await User.findById(decoded.id).select('-password');
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: 'User not found',
                statusCode: 401
            });
        }
        return next();
    } catch (error) {
        return next(error);
    }
};

export default protect;
