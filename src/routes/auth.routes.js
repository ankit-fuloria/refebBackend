const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const { signIn, register, getMe } = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth.middleware');

const router = Router();

// Phone-number logins are a small, guessable keyspace — throttle brute force.
const signInLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many sign-in attempts — try again in 15 minutes' },
});

router.post(
  '/signin',
  signInLimiter,
  [
    body('phone').notEmpty().withMessage('Phone is required'),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  signIn
);

router.post(
  '/register',
  [
    body('username').notEmpty().withMessage('Username is required'),
    body('phone').isNumeric().withMessage('Phone must be a number'),
    body('password')
      .isLength({ min: 6 })
      .withMessage('Password must be at least 6 characters'),
  ],
  register
);

router.get('/me', protect, getMe);

module.exports = router;
