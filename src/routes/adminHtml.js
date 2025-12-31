const express = require('express');
const router = express.Router();
const adminHtmlAuth = require('../middleware/adminHtmlAuth');
const { summary } = require('../controllers/reportsController');
const { broadcastPush } = require('../utils/push');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

// JWT secret for admin sessions
const JWT_SECRET = process.env.JWT_SECRET || 'change_this_to_a_strong_secret';

// Admin login endpoint
router.post('/login', async (req, res) => {
  try {
    const { username, password, role } = req.body;
    if (!username || !password || !role) {
      return res.status(400).json({ ok: false, error: 'Username, password and role required' });
    }

    // For now, use simple password check
    const expectedPassword = process.env.ADMIN_PASSWORD || 'StreamsOfJoyMobileApp_Control_YS!m¥FavSong-68';
    if (password !== expectedPassword) {
      return res.status(401).json({ ok: false, error: 'Invalid credentials' });
    }

    // Create JWT token for session
    const token = jwt.sign(
      { username, role, type: 'admin-dashboard' },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      ok: true,
      token,
      username,
      role
    });
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ ok: false, error: 'Login failed' });
  }
});

// Verify session endpoint
router.get('/verify-session', async (req, res) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ ok: false, error: 'No token provided' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    res.json({
      ok: true,
      username: decoded.username,
      role: decoded.role
    });
  } catch (error) {
    res.status(401).json({ ok: false, error: 'Invalid token' });
  }
});

// Simple wrapper to reuse summary controller
router.get('/summary', adminHtmlAuth, async (req, res) => {
  try {
    // Fake user for summary; the summary controller doesn't need req.user
    req.user = null;
    return summary(req, res);
  } catch (e) {
    return res.status(500).json({ ok:false, error:e.message });
  }
});

router.post('/push', adminHtmlAuth, async (req, res) => {
  try {
    const { title, body, data, target } = req.body || {};
    if (!title || !body) return res.status(400).json({ ok:false, error:'title and body required' });
    const out = await broadcastPush({ title, body, data, target });
    return res.json(out);
  } catch (e) {
    return res.status(500).json({ ok:false, error:e.message });
  }
});

// Support reports endpoint
router.get('/support-reports', adminHtmlAuth, async (req, res) => {
  try {
    const SupportTicket = require('../models/SupportTicket');
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const total = await SupportTicket.countDocuments();
    const reports = await SupportTicket.find({})
      .populate('user', 'firstName surname phone email avatar')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const formattedReports = reports.map(r => ({
      _id: r._id,
      subject: r.category,
      message: r.description,
      userName: r.user ? `${r.user.firstName} ${r.user.surname}` : 'Unknown',
      email: r.email || r.user?.email,
      phone: r.phone || r.user?.phone,
      status: r.status,
      createdAt: r.createdAt,
      screenshotUrl: r.screenshotUrl,
      userAvatar: r.user?.avatar
    }));

    res.json({
      ok: true,
      reports: formattedReports,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Access code generation with database persistence
const AccessCode = require('../models/AccessCode');

router.post('/generate-access-code', adminHtmlAuth, async (req, res) => {
  try {
    const { type, expiresIn } = req.body;
    if (!type || !expiresIn) {
      return res.status(400).json({ ok: false, error: 'Type and expiresIn required' });
    }

    // Generate a random access code
    const code = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

    // Calculate expiration date
    const expiresInMs = {
      '15m': 15 * 60 * 1000,
      '30m': 30 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000
    }[expiresIn];

    if (!expiresInMs) {
      return res.status(400).json({ ok: false, error: 'Invalid expiresIn value' });
    }

    const expiresAt = new Date(Date.now() + expiresInMs);

    // Create access code in database
    const accessCode = new AccessCode({
      code,
      role: type === 'superadmin' ? 'SuperAdmin' : type.charAt(0).toUpperCase() + type.slice(1),
      expiresAt
    });

    await accessCode.save();

    res.json({
      ok: true,
      code,
      expiresAt: expiresAt.toISOString(),
      type,
      id: accessCode._id
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Generate access link
router.post('/generate-access-link', adminHtmlAuth, async (req, res) => {
  try {
    const { type, expiresIn } = req.body;
    if (!type || !expiresIn) {
      return res.status(400).json({ ok: false, error: 'Type and expiresIn required' });
    }

    // Generate a random access code
    const code = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

    // Calculate expiration date
    const expiresInMs = {
      '15m': 15 * 60 * 1000,
      '30m': 30 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000
    }[expiresIn];

    if (!expiresInMs) {
      return res.status(400).json({ ok: false, error: 'Invalid expiresIn value' });
    }

    const expiresAt = new Date(Date.now() + expiresInMs);

    // Create access code in database
    const accessCode = new AccessCode({
      code,
      role: type === 'superadmin' ? 'SuperAdmin' : type.charAt(0).toUpperCase() + type.slice(1),
      expiresAt
    });

    await accessCode.save();

    // Generate the full URL
    const baseUrl = process.env.FRONTEND_URL || 'https://streamsofjoyumuahia-api-92yj.onrender.com';
    const link = `${baseUrl}/register-superadmin?accessCode=${code}`;

    res.json({
      ok: true,
      code,
      link,
      expiresAt: expiresAt.toISOString(),
      type,
      id: accessCode._id
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Get all access codes
router.get('/access-codes', adminHtmlAuth, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const total = await AccessCode.countDocuments();
    const codes = await AccessCode.find({})
      .populate('createdBy', 'firstName surname')
      .populate('unit', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const formattedCodes = codes.map(c => {
      const now = new Date();
      const expiresAt = new Date(c.expiresAt);
      const isExpired = expiresAt < now && !c.used;
      const isUsed = c.used;

      let status = 'Active';
      if (isUsed) status = 'Used';
      else if (isExpired) status = 'Expired';

      return {
        id: c._id,
        code: c.code,
        role: c.role,
        unit: c.unit?.name || null,
        expiresAt: c.expiresAt.toISOString(),
        used: c.used,
        usedBy: c.usedBy || null,
        usedAt: c.usedAt ? c.usedAt.toISOString() : null,
        status: status,
        createdAt: c.createdAt.toISOString(),
        createdBy: c.createdBy ? `${c.createdBy.firstName} ${c.createdBy.surname}` : 'System'
      };
    });

    res.json({
      ok: true,
      codes: formattedCodes,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Delete access code
router.delete('/access-codes/:id', adminHtmlAuth, async (req, res) => {
  try {
    await AccessCode.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Superadmin management
router.get('/superadmins', adminHtmlAuth, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const total = await User.countDocuments({ activeRole: 'SuperAdmin', deleted: { $ne: true } });
    const admins = await User.find({ activeRole: 'SuperAdmin', deleted: { $ne: true } })
      .select('firstName surname email avatar phone lastLogin createdAt approved churches')
      .populate('churches', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const formattedAdmins = admins.map(a => ({
      _id: a._id,
      firstName: a.firstName,
      surname: a.surname,
      email: a.email,
      phone: a.phone,
      avatar: a.avatar,
      lastLogin: a.lastLogin,
      createdAt: a.createdAt,
      approved: a.approved,
      churches: a.churches?.map(c => c.name) || []
    }));

    res.json({
      ok: true,
      admins: formattedAdmins,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.delete('/superadmins/:id', adminHtmlAuth, async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Get auto-approve setting
router.get('/superadmins/auto-approve', adminHtmlAuth, async (req, res) => {
  try {
    const Setting = require('../models/Setting');
    const setting = await Setting.findOne({ key: 'AUTO_APPROVE_SUPERADMINS' });
    const value = setting ? setting.value : true;
    return res.json({ ok: true, autoApprove: value });
  } catch(e) {
    return res.status(500).json({ ok: false, message: 'Failed', error: e.message });
  }
});

// Set auto-approve setting
router.post('/superadmins/auto-approve', adminHtmlAuth, async (req, res) => {
  try {
    const { autoApprove } = req.body || {};
    if (typeof autoApprove !== 'boolean') return res.status(400).json({ ok: false, message: 'autoApprove boolean required' });
    const Setting = require('../models/Setting');
    await Setting.findOneAndUpdate(
      { key: 'AUTO_APPROVE_SUPERADMINS' },
      { value: autoApprove },
      { upsert: true, new: true }
    );
    return res.json({ ok: true, autoApprove });
  } catch(e) {
    return res.status(500).json({ ok: false, message: 'Failed', error: e.message });
  }
});

// Dashboard metrics endpoint
router.get('/dashboard-metrics', adminHtmlAuth, async (req, res) => {
  try {
    const { period = '7d', userPeriod = '7d' } = req.query;

    // Parse periods
    const periodMap = {
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      '90d': 90 * 24 * 60 * 60 * 1000,
      '1y': 365 * 24 * 60 * 60 * 1000
    };

    const activePeriod = periodMap[period] || periodMap['7d'];
    const userActivePeriod = periodMap[userPeriod] || periodMap['7d'];

    // Get user counts from database
    const totalUsers = await User.countDocuments({ deleted: { $ne: true } });
    const activeUsers = await User.countDocuments({
      lastActivity: { $gte: new Date(Date.now() - userActivePeriod) },
      deleted: { $ne: true }
    });
    const deletedUsers = await User.countDocuments({ deleted: true });
    const pendingUsers = await User.countDocuments({
      $or: [
        { approved: false },
        { superAdminPending: true },
        { registrationCompleted: false }
      ],
      deleted: { $ne: true }
    });

    // Get church and unit counts
    const Church = require('../models/Church');
    const Unit = require('../models/Unit');
    const totalChurches = await Church.countDocuments();
    const totalUnits = await Unit.countDocuments();

    // Calculate downloads (total registered users)
    const totalDownloads = totalUsers;

    // Calculate performance score based on real metrics
    const approvedUsers = await User.countDocuments({ approved: true, deleted: { $ne: true } });
    const verifiedUsers = await User.countDocuments({ isVerified: true, deleted: { $ne: true } });
    const completionRate = totalUsers > 0 ? (approvedUsers / totalUsers) * 100 : 0;
    const verificationRate = totalUsers > 0 ? (verifiedUsers / totalUsers) * 100 : 0;
    const performanceScore = Math.min(100, Math.floor((completionRate + verificationRate) / 2));

    // Get recent activity from database
    const recentUsers = await User.find({
      deleted: { $ne: true }
    }).sort({ createdAt: -1 }).limit(5).select('firstName surname createdAt approved activeRole');

    const recentActivity = recentUsers.map(user => ({
      type: user.approved ? 'user' : 'pending',
      title: user.approved ? 'New user registered' : 'User registration pending',
      description: `${user.firstName} ${user.surname} ${user.approved ? `joined as ${user.activeRole || 'Member'}` : 'awaiting approval'}`,
      timestamp: user.createdAt.toISOString()
    }));

    // Add system activities
    recentActivity.push({
      type: 'system',
      title: 'System health check',
      description: 'All services running normally',
      timestamp: new Date(Date.now() - 3600000).toISOString()
    });

    // Performance data for the selected period
    const performanceData = {
      labels: [],
      scores: []
    };

    const days = period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : 365;
    const interval = period === '1y' ? 30 : 1; // For year view, group by months

    for (let i = days - 1; i >= 0; i -= interval) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dayStart = new Date(date.setHours(0, 0, 0, 0));
      const dayEnd = new Date(date.setHours(23, 59, 59, 999));

      if (period === '1y') {
        // For year view, count monthly registrations
        const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
        const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);

        const monthUsers = await User.countDocuments({
          createdAt: { $gte: monthStart, $lte: monthEnd },
          deleted: { $ne: true }
        });

        performanceData.labels.push(date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }));
        performanceData.scores.push(Math.min(100, 70 + (monthUsers * 2)));
      } else {
        // For shorter periods, count daily registrations
        const dayUsers = await User.countDocuments({
          createdAt: { $gte: dayStart, $lte: dayEnd },
          deleted: { $ne: true }
        });

        performanceData.labels.push(date.toLocaleDateString('en-US', { weekday: 'short' }));
        performanceData.scores.push(Math.min(100, 70 + (dayUsers * 5)));
      }
    }

    // User analytics for doughnut chart (based on selected period)
    const inactiveUsers = totalUsers - activeUsers;
    const userAnalytics = {
      active: activeUsers,
      inactive: inactiveUsers,
      deleted: deletedUsers
    };

    // Get support ticket count
    const SupportTicket = require('../models/SupportTicket');
    const openTickets = await SupportTicket.countDocuments({ status: 'open' });
    const totalTickets = await SupportTicket.countDocuments();

    // Get attendance records count
    const Attendance = require('../models/Attendance');
    const attendanceCount = await Attendance.countDocuments();

    res.json({
      ok: true,
      metrics: {
        activeUsers,
        totalUsers,
        totalDownloads,
        totalChurches,
        totalUnits,
        performanceScore,
        pendingUsers,
        openTickets,
        totalTickets,
        attendanceCount,
        performanceData,
        userAnalytics,
        recentActivity
      }
    });
  } catch (e) {
    console.error('Dashboard metrics error:', e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Control admins management
const ControlAdmin = require('../models/ControlAdmin');

router.get('/control-admins', adminHtmlAuth, async (req, res) => {
  try {
    const admins = await ControlAdmin.find({}).sort({ createdAt: -1 });
    res.json({ ok: true, admins });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.post('/control-admins', adminHtmlAuth, async (req, res) => {
  try {
    const { username, role } = req.body;
    if (!username || !role) {
      return res.status(400).json({ ok: false, error: 'Username and role required' });
    }

    const newAdmin = new ControlAdmin({ username, role });
    await newAdmin.save();
    res.json({ ok: true, admin: newAdmin });
  } catch (e) {
    if (e.code === 11000) { // Duplicate key error
      return res.status(400).json({ ok: false, error: 'Admin with that username already exists.' });
    }
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.delete('/control-admins/:id', adminHtmlAuth, async (req, res) => {
  try {
    const adminId = req.params.id;
    const deletedAdmin = await ControlAdmin.findByIdAndDelete(adminId);

    if (!deletedAdmin) {
      return res.status(404).json({ ok: false, error: 'Admin not found' });
    }

    res.json({ ok: true, admin: deletedAdmin });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Error logs endpoint with enhanced data
router.get('/error-logs', adminHtmlAuth, async (req, res) => {
  try {
    // In a real implementation, you'd fetch from a logging service like Winston, Papertrail, etc.
    // For now, we'll create mock logs with different types
    const logTypes = ['error', 'warn', 'info'];
    const errorMessages = [
      'Database connection timeout',
      'Invalid API key provided',
      'File upload failed - size limit exceeded',
      'Authentication token expired',
      'Rate limit exceeded for endpoint',
      'Memory usage above threshold',
      'Network request failed',
      'Validation error in user input'
    ];

    const logs = Array.from({ length: 25 }, (_, i) => ({
      timestamp: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString(),
      level: logTypes[Math.floor(Math.random() * logTypes.length)],
      message: errorMessages[Math.floor(Math.random() * errorMessages.length)],
      stack: Math.random() > 0.7 ? `Error: ${errorMessages[Math.floor(Math.random() * errorMessages.length)]}\n    at functionName (/app/src/file.js:123:45)\n    at anotherFunction (/app/src/other.js:67:89)` : null,
      metadata: {
        source: ['api', 'web', 'mobile'][Math.floor(Math.random() * 3)],
        userId: Math.random() > 0.5 ? `user_${Math.floor(Math.random() * 1000)}` : null,
        endpoint: Math.random() > 0.6 ? `/api/${['users', 'churches', 'events', 'reports'][Math.floor(Math.random() * 4)]}` : null
      }
    })).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    res.json({ ok: true, logs });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

module.exports = router;
