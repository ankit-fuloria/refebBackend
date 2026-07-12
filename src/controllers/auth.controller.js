const { validationResult } = require('express-validator');
const User = require('../models/user.model');
const { generateToken, generateGameToken } = require('../utils/token');

// POST /api/auth/signin
const signIn = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg });
    }

    const { phone, password } = req.body;

    const user = await User.findOne({ phone }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid phone or password' });
    }

    if (!user.isActive) {
      return res.status(403).json({ message: 'Account is deactivated' });
    }

    const token = generateToken({ id: user._id, typeOfUser: user.typeOfUser });
    const gameToken = generateGameToken();

    res.status(200).json({
      user: user.toAuthJSON(),
      token,
      gameToken,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg });
    }

    const { username, phone, emailId, password } = req.body;

    // Public self-registration only ever creates a Customer account — staff
    // accounts (Admin, Warehouse, QC, Store, Repair, ReadyToSell, Purchase)
    // can only be created by an Admin via POST /api/users. `typeOfUser` is
    // deliberately NOT read from the request body here.
    const user = await User.create({ username, phone, emailId, password, typeOfUser: 'Customer' });
    const token = generateToken({ id: user._id, typeOfUser: user.typeOfUser });
    const gameToken = generateGameToken();

    res.status(201).json({
      user: user.toAuthJSON(),
      token,
      gameToken,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/auth/me
const getMe = async (req, res) => {
  res.status(200).json({ user: req.user.toAuthJSON() });
};

module.exports = { signIn, register, getMe };
