const express = require('express');
const router = express.Router();
const { start, completeSuperAdmin, login, signToken, updatePassword } = require('../controllers/authController');
const { authMiddleware } = require('../middleware/auth');
const User = require('../models/User');

router.post('/start', start); // { phone } or { accessCode }
// Complete SuperAdmin registration (email OTP already verified on client)
router.post('/complete-superadmin', completeSuperAdmin);
// Password login (token issued here)
router.post('/login', login);
// Update password for any user (e.g., forgot password)
router.post('/update-password', updatePassword);

// switch role
router.post('/switch-role', authMiddleware, async (req, res) => {
  const { role, activeUnitId } = req.body;
  const user = req.user;
  if (!role) return res.status(400).json({ error: 'role required' });
  const has = (user.roles || []).some(r => r.role === role);
  if (!has) return res.status(400).json({ error: 'User does not have this role' });

  // Validate and persist activeUnitId when provided. Only allow setting an
  // activeUnitId that the user actually has a role for (unless user is SuperAdmin).
  if (activeUnitId) {
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
    if (!isSuper) {
      const matched = (user.roles||[]).some(r => r.role === role && r.unit && String(r.unit) === String(activeUnitId));
      if (!matched) return res.status(400).json({ error: 'User does not have that role for the provided unit' });
    }
    user.activeUnitId = activeUnitId;
  } else {
    user.activeUnitId = null;
  }

  user.activeRole = role;
  await user.save();
  // Issue new token with updated activeRole
  const newToken = signToken(user, role);
  res.json({ ok: true, activeRole: role, activeUnitId: user.activeUnitId || null, token: newToken });
});

module.exports = router;
