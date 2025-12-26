const jwt = require('jsonwebtoken');

module.exports = function adminHtmlAuth(req, res, next) {
  try {
    // Check for JWT token first (new method)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'change_this_to_a_strong_secret');
      req.user = decoded;
      return next();
    }

    // Fallback to password header (old method)
    const provided = (req.headers['x-admin-password'] || '').toString();
    const expected = process.env.ADMIN_PASSWORD || 'StreamsOfJoyMobileApp_Control_YS!m¥FavSong-68';
    if (!provided || provided !== expected) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
    return next();
  } catch (e) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }
};
