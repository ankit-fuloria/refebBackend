const { verifyToken } = require('../utils/token');
const User = require('../models/user.model');

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Not authorised — no token' });
  }

  try {
    const decoded = verifyToken(authHeader.split(' ')[1]);
    req.user = await User.findById(decoded.id).select('-password');
    if (!req.user) {
      return res.status(401).json({ message: 'User no longer exists' });
    }
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

const adminOnly = (req, res, next) => {
  if (req.user?.typeOfUser !== 'Admin') {
    return res.status(403).json({ message: 'Admin access required' });
  }
  next();
};

// Gates a route group to Admin or a user whose `departments` includes ANY of
// the given department names. Use for business routes so a role's assigned
// departments (set at account creation / by admin) are actually enforced,
// not just used to decide what the frontend sidebar shows.
const requireDepartment = (...depts) => (req, res, next) => {
  if (req.user?.typeOfUser === 'Admin') return next();
  const has = (req.user?.departments || []).some((d) => depts.includes(d));
  if (!has) {
    return res.status(403).json({ message: `Requires access to: ${depts.join(', ')}` });
  }
  next();
};

module.exports = { protect, adminOnly, requireDepartment };
