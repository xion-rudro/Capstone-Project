import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

import AiRequest from '../models/AiRequest.js';
import ChatHistory from '../models/ChatHistory.js';
import Document from '../models/Document.js';
import Flashcard from '../models/Flashcard.js';
import Quiz from '../models/Quiz.js';
import StudyPlan from '../models/StudyPlan.js';
import StudyNote from '../models/StudyNote.js';
import Whiteboard from '../models/Whiteboard.js';
import Subject from '../models/Subject.js';
import User from '../models/User.js';
import { getGridFSBucket } from '../config/gridfs.js';
import { createAdminToken, isAdminConfigured, isConfiguredAdminEmail, verifyAdminPassword } from '../utils/adminAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ACTIVE_WINDOW_MS = 15 * 60 * 1000;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const loginAdmin = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Please provide email and password', statusCode: 400 });
    }
    if (!isAdminConfigured()) {
      return res.status(503).json({ success: false, error: 'Administrator login is not configured', statusCode: 503 });
    }
    if (!isConfiguredAdminEmail(email) || !(await verifyAdminPassword(password))) {
      return res.status(401).json({ success: false, error: 'Invalid credentials', statusCode: 401 });
    }

    const adminEmail = process.env.ADMIN_EMAIL.trim().toLowerCase();
    res.status(200).json({
      success: true,
      user: { id: 'admin', username: 'Administrator', email: adminEmail, isAdmin: true },
      token: createAdminToken(adminEmail),
      message: 'Administrator login successful',
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminDashboard = async (req, res, next) => {
  try {
    const now = Date.now();
    const activeSince = new Date(now - ACTIVE_WINDOW_MS);
    const since24Hours = new Date(now - 24 * 60 * 60 * 1000);
    const [totalUsers, activeUsers, blockedUsers, aiRequests24h, failedAiRequests24h, requestsByAction, recentAiRequests] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ isBlocked: { $ne: true }, lastActiveAt: { $gte: activeSince } }),
      User.countDocuments({ isBlocked: true }),
      AiRequest.countDocuments({ createdAt: { $gte: since24Hours } }),
      AiRequest.countDocuments({ createdAt: { $gte: since24Hours }, status: 'failed' }),
      AiRequest.aggregate([
        { $match: { createdAt: { $gte: since24Hours } } },
        { $group: { _id: '$action', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      AiRequest.find({ createdAt: { $gte: since24Hours } })
        .populate('userId', 'username email')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
    ]);

    res.status(200).json({
      success: true,
      data: {
        summary: { totalUsers, activeUsers, blockedUsers, aiRequests24h, failedAiRequests24h, activeWindowMinutes: 15 },
        requestsByAction: requestsByAction.map((item) => ({ action: item._id, count: item.count })),
        recentAiRequests,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getUsers = async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim().slice(0, 100);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const query = search
      ? { $or: [
        { username: { $regex: escapeRegex(search), $options: 'i' } },
        { email: { $regex: escapeRegex(search), $options: 'i' } },
      ] }
      : {};
    const [users, total] = await Promise.all([
      User.find(query).select('username email isBlocked blockedAt lastActiveAt createdAt').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(query),
    ]);
    const activeCutoff = Date.now() - ACTIVE_WINDOW_MS;

    res.status(200).json({
      success: true,
      data: {
        users: users.map((user) => ({ ...user, isActive: !user.isBlocked && user.lastActiveAt && new Date(user.lastActiveAt).getTime() >= activeCutoff })),
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const setUserBlocked = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || typeof req.body.blocked !== 'boolean') {
      return res.status(400).json({ success: false, error: 'Provide a valid user and blocked value', statusCode: 400 });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found', statusCode: 404 });

    user.isBlocked = req.body.blocked;
    user.blockedAt = user.isBlocked ? new Date() : null;
    await user.save();
    res.status(200).json({ success: true, data: { id: user._id, isBlocked: user.isBlocked }, message: user.isBlocked ? 'User blocked' : 'User unblocked' });
  } catch (error) {
    next(error);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ success: false, error: 'User not found', statusCode: 404 });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found', statusCode: 404 });

    const documents = await Document.find({ userId: user._id }).select('filePath');
    const bucket = getGridFSBucket();
    const storedFiles = await bucket.find({ 'metadata.userId': user._id }).toArray();
    await Promise.all(storedFiles.map((file) => bucket.delete(file._id)));

    const uploadsDirectory = path.resolve(__dirname, '../uploads/documents');
    await Promise.all(documents.filter((document) => document.filePath).map((document) => {
      const oldPath = path.join(uploadsDirectory, path.basename(document.filePath));
      return fs.unlink(oldPath).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }));

    await Promise.all([
      AiRequest.deleteMany({ userId: user._id }),
      ChatHistory.deleteMany({ userId: user._id }),
      Document.deleteMany({ userId: user._id }),
      Flashcard.deleteMany({ userId: user._id }),
      Quiz.deleteMany({ userId: user._id }),
      StudyPlan.deleteMany({ userId: user._id }),
      StudyNote.deleteMany({ userId: user._id }),
      Whiteboard.deleteMany({ userId: user._id }),
      Subject.deleteMany({ userId: user._id }),
    ]);
    await user.deleteOne();

    res.status(200).json({ success: true, message: 'User and associated learning data deleted' });
  } catch (error) {
    next(error);
  }
};
