import express from 'express';
import { body, validationResult } from 'express-validator';
import { deleteUser, getAdminDashboard, getUsers, loginAdmin, setUserBlocked } from '../controllers/adminController.js';
import adminLoginRateLimit from '../middleware/adminLoginRateLimit.js';
import protectAdmin from '../middleware/protectAdmin.js';

const router = express.Router();

const validateLogin = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, error: errors.array()[0].msg, statusCode: 400 });
  }
  next();
};

router.post('/auth/login', [
  body('email').trim().isEmail().withMessage('Please provide a valid email'),
  body('password').notEmpty().withMessage('Password is required'),
], validateLogin, adminLoginRateLimit, loginAdmin);
router.use(protectAdmin);
router.get('/dashboard', getAdminDashboard);
router.get('/users', getUsers);
router.put('/users/:id/block', setUserBlocked);
router.delete('/users/:id', deleteUser);

export default router;
