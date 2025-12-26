const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { registerDeviceToken, broadcastPush } = require('../utils/push');

router.post('/register', authMiddleware, async (req, res) => {
  const { token, platform } = req.body || {};
  if(!token) return res.status(400).json({ ok:false, error:'token required' });
  const saved = await registerDeviceToken(req.user?._id, token, platform);
  res.json({ ok: true, device: saved });
});

router.post('/broadcast', authMiddleware, async (req, res) => {
  const { title, body, data, icon, target, priority, scheduledFor, notificationType } = req.body || {};
  if(!title || !body) return res.status(400).json({ ok:false, error:'title and body required' });

  // If scheduled, handle scheduling (for now, just send immediately)
  if (scheduledFor) {
    const scheduledTime = new Date(scheduledFor);
    const now = new Date();
    if (scheduledTime > now) {
      // For now, we'll implement basic scheduling by delaying the send
      // In production, you'd want to use a job queue like Bull or Agenda
      const delay = scheduledTime.getTime() - now.getTime();
      setTimeout(async () => {
        const out = await broadcastPush({ title, body, data, icon, target, priority, notificationType });
        console.log('Scheduled notification sent:', out);
      }, delay);
      return res.json({ ok: true, message: 'Notification scheduled', scheduledFor });
    }
  }

  const out = await broadcastPush({ title, body, data, icon, target, priority, notificationType });
  res.json(out);
});

module.exports = router;
