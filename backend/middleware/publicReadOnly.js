/**
 * For routers mounted both publicly and behind authMiddleware: the public
 * mount only serves reads, so changes must go through /api/admin/...
 */
const publicReadOnly = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  return res.status(401).json({ success: false, message: 'Access denied. Sign in as an admin.' });
};

module.exports = publicReadOnly;
