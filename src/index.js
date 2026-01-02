const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');
// Ensure .env is loaded from backend root regardless of current working directory
dotenv.config({ path: path.resolve(__dirname, '../.env') });
const connectDB = require('./config/db');
const { seedUnits } = require('../scripts/seedUnits');
const { seedHierarchy } = require('../scripts/seedHierarchy');
const cron = require('node-cron');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const unitRoutes = require('./routes/units');
const accessCodeRoutes = require('./routes/accessCodes');
const attendanceRoutes = require('./routes/attendance');
const addAttendanceMainChurchRoutes = require('./routes/addAttendanceMainChurch');
const addAttendanceYSRoutes = require('./routes/addAttendanceYS');
const eventRoutes = require('./routes/events');
const invitationsRoutes = require('./routes/invitations');
const reportRoutes = require('./routes/reports');
const messageRoutes = require('./routes/messages');
const announcementRoutes = require('./routes/announcements');
const testimonyRoutes = require('./routes/testimonies');
const soulsRoutes = require('./routes/souls');
const financeRoutes = require('./routes/finance');
const financeCategoriesRoutes = require('./routes/financeCategories');
const shopRoutes = require('./routes/shop');
const otpRoutes = require('./routes/otpRoute');
const mailOtpRoutes = require('./routes/mailOtp');
const supportRoutes = require('./routes/support');
const invitesRoutes = require('./routes/invites');
const summaryRoutes = require('./routes/summary');
const achievementsRoutes = require('./routes/achievements');
const assistsRoutes = require('./routes/assists');
const songsRoutes = require('./routes/songs');
const marriagesRoutes = require('./routes/marriages');
const recoveredAddictsRoutes = require('./routes/recoveredAddicts');
const pushRoutes = require('./routes/push');
const workPlansRoutes = require('./routes/workPlans');
const churchesRoutes = require('./routes/churches');
const ministryAdminsRoutes = require('./routes/ministryAdmins');
const superAdminsRoutes = require('./routes/superAdmins');
const adminHtmlRoutes = require('./routes/adminHtml');
const joinRequestsRoutes = require('./routes/joinRequests');
const notificationsRoutes = require('./routes/notifications');
const adminFinanceRoutes = require('./routes/adminFinance');
const locationsRoutes = require('./routes/locations');
// path already required above

const cloudinary = require('cloudinary').v2;
// Cloudinary configuration:
// Prefer explicit vars, but allow single CLOUDINARY_URL fallback (cloudinary://key:secret@cloudname)
if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET.replace(/\\n/g, '\n'),
    secure: true
  });
} else if (process.env.CLOUDINARY_URL) {
  // Let SDK parse CLOUDINARY_URL
  cloudinary.config({ secure: true });
  console.log('[cloudinary] Using CLOUDINARY_URL fallback (ensure this is not committed)');
} else {
  console.warn('[cloudinary] Missing Cloudinary credentials. Uploads will fail until env vars are set.');
}

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());
app.use(morgan('dev'));

// Startup diagnostics (non-sensitive)
if (process.env.EMAIL_DEBUG === 'true' || process.env.EMAIL_DEBUG === true) {
  const keySet = !!process.env.RESEND_API_KEY;
  console.log('[startup] Resend key present:', keySet ? 'yes' : 'no');
  if (keySet) {
    console.log('[startup] Resend key length:', process.env.RESEND_API_KEY.length);
  }
  console.log('[startup] RESEND_FROM:', process.env.RESEND_FROM || '(not set)');
  console.log('[startup] SKIP_EMAIL:', process.env.SKIP_EMAIL);
}

connectDB().then(async () => {
  try {
    const res = await seedHierarchy();
    if (res?.ok) {
      console.log('[startup] Hierarchy seeding ensured.');
    } else {
      console.warn('[startup] Hierarchy seeding error:', res?.error || 'unknown');
    }
  } catch (e) {
    console.warn('[startup] Failed to seed hierarchy:', e.message);
  }

  try {
    const result = await seedUnits();
    if (result?.created >= 0) {
      const parts = [`created: ${result.created ?? 0}`];
      if (result?.updated) parts.push(`updated: ${result.updated}`);
      if (typeof result?.skipped === 'number') parts.push(`skipped: ${result.skipped}`);
      console.log(`[startup] Default units seeding ensured (${parts.join(', ')}).`);
    } else if (result?.error) {
      console.warn('[startup] Default units seeding error:', result.error);
    }
  } catch (e) {
    console.warn('[startup] Failed to seed default units:', e.message);
  }

  // Schedule event reminders: run every hour
  cron.schedule('0 * * * *', async () => {
    try {
      const Event = require('./models/Event');
      const now = new Date();
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const startOfTomorrow = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());
      const endOfTomorrow = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 23, 59, 59);

      const eventsToRemind = await Event.find({
        reminder: true,
        reminderSent: false,
        date: { $gte: startOfTomorrow, $lte: endOfTomorrow }
      });

      for (const event of eventsToRemind) {
        try {
          const { broadcastPush } = require('./utils/push');
          await broadcastPush({
            title: 'Event Reminder',
            body: `Don't forget: ${event.title} tomorrow at ${event.date ? new Date(event.date).toLocaleTimeString() : 'TBD'}${event.venue ? ' at ' + event.venue : ''}`,
            data: { type: 'event', id: event._id.toString() }
          });
          event.reminderSent = true;
          await event.save();
        } catch (err) {
          console.error('Failed to send reminder for event:', event._id, err);
        }
      }
    } catch (err) {
      console.error('Event reminder cron error:', err);
    }
  });
});


app.use(express.static(path.join(__dirname, 'public')));

/*
app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/register.html'));
}); */

// Public first superadmin registration form (HTML) – creates initial multi superadmin or pending single
app.get('/register-superadmin', (req,res)=>{
  res.sendFile(path.join(__dirname, 'public/register-superadmin.html'));
});

// Public prototype admin dashboard (behind simple client-side login for now)
app.get('/admin', (req,res)=>{
  res.sendFile(path.join(__dirname, 'public/admin-dashboard.html'));
});


app.post('/auth/seed-admin', async (req, res) => {
  try {
    const user = await seedSuperAdmin(req.body);
    if(user.isError){
      res.status(500).json({ok:false,user})
    }
    return res.json({
      ok: true,
      message: 'Super Admin created (or already exists)',
      user:user?.user,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/', async (req, res) => {
  try {
    return res.json({
      ok: true,
      message: 'backend running smoothly',
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, message: err.message });
  }
});


app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api', otpRoutes);
app.use('/api', mailOtpRoutes);
app.use('/api/units', unitRoutes);
app.use('/api/access-codes', accessCodeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/add-attendance-main-church', addAttendanceMainChurchRoutes);
app.use('/api/add-attendance-ys', addAttendanceYSRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/invitations', invitationsRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/testimonies', testimonyRoutes);
app.use('/api/souls', soulsRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/finance-categories', financeCategoriesRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/invites', invitesRoutes);
app.use('/api/summary', summaryRoutes);
app.use('/api/achievements', achievementsRoutes);
app.use('/api/assists', assistsRoutes);
app.use('/api/songs', songsRoutes);
app.use('/api/marriages', marriagesRoutes);
app.use('/api/recovered-addicts', recoveredAddictsRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/workplans', workPlansRoutes);
app.use('/api/churches', churchesRoutes);
app.use('/api/ministry-admins', ministryAdminsRoutes);
app.use('/api', superAdminsRoutes);
app.use('/api/join-requests', joinRequestsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/admin-finance', adminFinanceRoutes);
app.use('/api/locations', locationsRoutes);
// Admin HTML API (password-protected with x-admin-password)
app.use('/admin-api', adminHtmlRoutes);

// Lightweight health endpoint to verify cloudinary configuration (non-sensitive)
app.get('/api/health/cloudinary', (req, res) => {
  try {
    const cfg = cloudinary.config();
    return res.json({
      ok: true,
      cloud_name: cfg.cloud_name ? 'set' : 'missing',
      secure: cfg.secure === true,
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});

// Cloudinary upload endpoint for profile images
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });
const User = require('./models/User');
const { run, seedSuperAdmin } = require('../scripts/seedAdmin');
// Helper to wrap upload_stream in a Promise
function uploadBufferToCloudinary(buffer, options = {}) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (err, result) => {
      if (err) return reject(err);
      resolve(result);
    });
    stream.end(buffer);
  });
}

app.post('/api/upload/profile', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, error: 'file required' });
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ ok: false, error: 'userId required' });
  try {
    if (!cloudinary.config().cloud_name) {
      return res.status(500).json({ ok: false, error: 'Cloudinary not configured on server' });
    }
    const result = await uploadBufferToCloudinary(req.file.buffer, {
      resource_type: 'image',
      folder: 'soj_profiles',
      transformation: [{ width: 512, height: 512, crop: 'limit' }]
    });
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ ok: false, error: 'User not found' });
    user.profile = user.profile || {};
    user.profile.avatar = result.secure_url;
    await user.save();
    return res.json({ ok: true, url: result.secure_url });
  } catch (err) {
    console.error('[cloudinary] upload error', err);
    return res.status(500).json({ ok: false, error: 'Upload failed', details: err?.message });
  }
});

// Upload endpoint for message attachments (images/files)
app.post('/api/upload/message', upload.single('file'), async (req,res)=>{
  if (!req.file) return res.status(400).json({ ok:false, error:'file required' });
  try {
    if (!cloudinary.config().cloud_name) {
      return res.status(500).json({ ok:false, error:'Cloudinary not configured on server' });
    }
    const result = await uploadBufferToCloudinary(req.file.buffer, {
      resource_type: 'auto',
      folder: 'soj_messages'
    });
    return res.json({ ok:true, url: result.secure_url, bytes: result.bytes, format: result.format, resource_type: result.resource_type, public_id: result.public_id });
  } catch (err) {
    console.error('[cloudinary] message upload error', err);
    return res.status(500).json({ ok:false, error:'Upload failed', details: err?.message });
  }
});

// Start server with socket.io
const http = require('http').createServer(app);
const io = require('socket.io')(http, { cors: { origin: '*' } });

// Redis adapter for Socket.IO
const { createClient } = require('redis');
const { createAdapter } = require('@socket.io/redis-adapter');

if (process.env.REDIS_URL) {
  console.log('[startup] Redis URL found, attempting to connect for Socket.IO adapter...');
  const pubClient = createClient({ url: process.env.REDIS_URL });
  const subClient = pubClient.duplicate();

  Promise.all([pubClient.connect(), subClient.connect()]).then(() => {
    io.adapter(createAdapter(pubClient, subClient));
    console.log('[startup] Socket.IO Redis adapter connected successfully.');
  }).catch((err) => {
    console.error('[startup] Failed to connect Socket.IO to Redis adapter. Real-time will not be scalable.', err);
  });
} else {
  console.warn('[startup] REDIS_URL not found. Socket.IO will run in standalone mode (not scalable).');
}


// Replace in-memory onlineUsers with scalable room-based approach
app.set('io', io);
// app.set('onlineUsers', onlineUsers); // This is now managed by the redis adapter

io.on('connection', (socket) => {
  console.log('socket connected', socket.id);
  // client must emit 'register' with its userId after connecting
  socket.on('register', (payload) => {
    const { userId } = payload || {};
    console.log('socket.register called', { socketId: socket.id, payload });
    if (userId) {
      // Join a room named after the user's ID for direct messaging
      socket.join(userId);
      console.log('socket.register: user joined room', { userId, socketId: socket.id });
    }
  });

  // This is a sample direct handler, but the main logic is now in the controller
  // Kept for reference or simple cases
  socket.on('sendMessage', async (payload) => {
    const { toUserId, text, fromUserId } = payload || {};
    if (!toUserId || !text || !fromUserId) return;
    const Message = require('./models/Message');
    const msg = await Message.create({ from: fromUserId, to: toUserId, text });
    // Emit to the recipient's room
    io.to(toUserId).emit('message', { message: msg });
    // no need to check delivery status here as it's less reliable with multiple instances
    // optionally emit ack to sender
    socket.emit('messageSent', { message: msg });
  });

  socket.on('disconnect', () => {
    console.log('socket disconnected', socket.id);
    // No need to manually clean up rooms or users, socket.io adapter handles this
  });
});

const PORT = process.env.PORT || 4000;
http.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
