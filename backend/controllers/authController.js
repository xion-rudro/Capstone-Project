import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { createAdminToken, isAdminConfigured, isConfiguredAdminEmail, verifyAdminPassword } from '../utils/adminAuth.js';

// Generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '30d',
  });
};

// @desc    Register a new user
export const register = async (req, res, next) => {
  try {
    const { username, email, password } = req.body;

    if (isConfiguredAdminEmail(email)) {
      return res.status(409).json({ success: false, error: 'This email is reserved for administrator access', statusCode: 409 });
    }

    // Check if email OR username already exists
    const userExists = await User.findOne({ $or: [{ email }, { username }] });
    if (userExists) {
      return res.status(400).json({
        success: false,
        error:
          userExists.email === email
            ? 'Email already exists'
            : 'Username already exists',
        statusCode: 400,
      });
    }

    const user = await User.create({
      username,
      email,
      password,
      lastActiveAt: new Date(),
    });

    const token = generateToken(user._id);

    res.status(201).json({
      success: true,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        profileImage: user.profileImage,
        isAdmin: false,
      },
      token,
      message: 'Registration successful',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Login user
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Please provide email and password',
        statusCode: 400,
      });
    }

    if (isConfiguredAdminEmail(email)) {
      if (!isAdminConfigured()) {
        return res.status(503).json({ success: false, error: 'Administrator login is not configured', statusCode: 503 });
      }
      if (!(await verifyAdminPassword(password))) {
        return res.status(401).json({ success: false, error: 'Invalid credentials', statusCode: 401 });
      }
      const adminEmail = process.env.ADMIN_EMAIL.trim().toLowerCase();
      return res.status(200).json({
        success: true,
        user: { id: 'admin', username: 'Administrator', email: adminEmail, isAdmin: true },
        token: createAdminToken(adminEmail),
        message: 'Administrator login successful',
      });
    }

    // Check for user (include password for comparison)
    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials',
        statusCode: 401,
      });
    }

    if (user.isBlocked) {
      return res.status(403).json({ success: false, error: 'This account has been blocked', statusCode: 403 });
    }

    // Check password
    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials',
        statusCode: 401,
      });
    }

    user.lastActiveAt = new Date();
    await user.save();

    // Generate token
    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        profileImage: user.profileImage,
        isAdmin: false,
      },
      token,
      message: 'Login successful',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get user profile
export const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found',
        statusCode: 404,
      });
    }

    res.status(200).json({
      success: true,
      data: {
        id: user._id,
        username: user.username,
        email: user.email,
        profileImage: user.profileImage,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user profile
export const updateProfile = async (req, res, next) => {
  try {
    const { username, email, profileImage } = req.body;
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found',
        statusCode: 404,
      });
    }

    if (username) user.username = username;
    if (email) user.email = email;
    if (profileImage) user.profileImage = profileImage;

    await user.save();

    res.status(200).json({
      success: true,
      data: {
        id: user._id,
        username: user.username,
        email: user.email,
        profileImage: user.profileImage,
      },
      message: 'Profile updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Change user password
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        error: 'Please provide current and new password',
        statusCode: 400,
      });
    }

    const user = await User.findById(req.user._id).select('+password');

    // Check current password
    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: 'Current password is incorrect',
        statusCode: 401,
      });
    }

    // Update password
    user.password = newPassword;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    next(error);
  }
};
