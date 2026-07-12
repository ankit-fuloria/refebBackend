const { validationResult } = require('express-validator');
const User = require('../models/user.model');
const { escapeRegex } = require('../utils/string.util');

// GET /api/users  (Admin only)
const getAllUsers = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, typeOfUser, search } = req.query;

    const filter = {};
    if (typeOfUser) filter.typeOfUser = typeOfUser;
    if (search) {
      const escaped = escapeRegex(search);
      filter.$or = [
        { username: { $regex: escaped, $options: 'i' } },
        { emailId: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .skip((page - 1) * limit)
        .limit(Number(limit))
        .sort({ createdAt: -1 }),
      User.countDocuments(filter),
    ]);

    res.status(200).json({
      users,
      total,
      page: Number(page),
      pages: Math.ceil(total / limit),
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/users  (Admin only) — create a new employee account
const createUser = async (req, res, next) => {
  try {
    const { username, phone, password, emailId, typeOfUser } = req.body;
    if (!username || !phone || !password) {
      return res.status(400).json({ message: 'username, phone and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    const user = await User.create({
      username, phone, password,
      emailId: emailId || undefined,
      typeOfUser: typeOfUser || 'Customer',
    });
    res.status(201).json({ user: user.toAuthJSON() });
  } catch (err) {
    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0] || 'field';
      return res.status(409).json({ message: `That ${field} is already in use` });
    }
    next(err);
  }
};

// GET /api/users/:id  (Admin only)
const getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/users/:id  (Admin only)
const updateUser = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg });
    }

    const { username, emailId, typeOfUser, wallet, isActive } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { username, emailId, typeOfUser, wallet, isActive },
      { new: true, runValidators: true }
    );
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/users/:id  (Admin only)
const deleteUser = async (req, res, next) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.status(200).json({ message: 'User deleted' });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/users/me  (self update)
const updateMe = async (req, res, next) => {
  try {
    const { username, emailId } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { username, emailId },
      { new: true, runValidators: true }
    );
    res.status(200).json({ user: user.toAuthJSON() });
  } catch (err) {
    next(err);
  }
};

module.exports = { createUser, getAllUsers, getUserById, updateUser, deleteUser, updateMe };
