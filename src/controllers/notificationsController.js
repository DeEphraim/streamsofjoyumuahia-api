const Notification = require('../models/Notification');

// GET /api/notifications - list current user's notifications (optional ?unread=true)
async function listNotifications(req, res) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ ok: false, message: 'Unauthorized' });
    const q = { user: user._id };
    if (req.query.unread === 'true') q.read = false;
    console.log('[listNotifications] query:', q, 'user:', user._id);
    const items = await Notification.find(q).sort({ createdAt: -1 }).limit(100);
    console.log('[listNotifications] found items:', items.length);
    return res.json({ ok: true, notifications: items });
  } catch (e) {
    console.error('listNotifications error', e);
    return res.status(500).json({ ok: false, message: 'Failed to list notifications' });
  }
}

// POST /api/notifications/:id/read - mark as read
async function markAsRead(req, res) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ ok: false, message: 'Unauthorized' });
    const id = req.params.id;
    const n = await Notification.findOne({ _id: id, user: user._id });
    if (!n) return res.status(404).json({ ok: false, message: 'Not found' });
    n.read = true;
    await n.save();
    return res.json({ ok: true, notification: n });
  } catch (e) {
    console.error('markAsRead error', e);
    return res.status(500).json({ ok: false, message: 'Failed to mark notification' });
  }
}

module.exports = { listNotifications, markAsRead };
