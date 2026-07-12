const { Router } = require('express');
const { protect, adminOnly } = require('../middleware/auth.middleware');
const {
  createUser,
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
  updateMe,
} = require('../controllers/user.controller');

const router = Router();

router.use(protect);

router.patch('/me', updateMe);

router.use(adminOnly);

router.post('/', createUser);
router.get('/', getAllUsers);
router.get('/:id', getUserById);
router.patch('/:id', updateUser);
router.delete('/:id', deleteUser);

// Admin: update a user's department access
router.patch('/:id/departments', async (req, res, next) => {
  try {
    const User = require('../models/user.model');
    const { departments } = req.body;
    if (!Array.isArray(departments)) {
      return res.status(400).json({ message: 'departments must be an array' });
    }
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { departments },
      { returnDocument: 'after', runValidators: true }
    );
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ user: user.toAuthJSON() });
  } catch (err) { next(err); }
});

module.exports = router;
