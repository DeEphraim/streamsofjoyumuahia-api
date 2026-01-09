const Announcement = require('../models/Announcement');
const User = require('../models/User');
const Notification = require('../models/Notification');

async function createAnnouncement(req, res) {
  const { title, body, message, pinned, targetAudience } = req.body;
  const a = await Announcement.create({
    title,
    body: body || message,
    pinned: !!pinned,
    targetAudience,
    author: req.user._id
  });

  // Prepare push payload
  const pushPayload = {
    title: 'Announcement',
    body: title || (body || message || '').slice(0, 80),
    data: { type: 'announcement', id: a._id.toString() }
  };

  try {
    const { broadcastPush } = require('../utils/push');
    // Fire-and-forget push broadcast
    broadcastPush(pushPayload).catch((err) => {
      console.warn('[createAnnouncement] broadcastPush failed', err);
    });
  } catch (err) {
    console.warn('[createAnnouncement] push util load failed', err);
  }

  // Persist Notification documents for affected users so clients can fetch them
  try {
    let userQuery = { deleted: { $ne: true } };
    console.log('[createAnnouncement] targetAudience:', targetAudience);
    if (targetAudience && targetAudience !== 'all') {
      // Reuse basic targeting logic similar to push util
      if (targetAudience === 'superadmins') {
        userQuery = { 'roles.role': 'SuperAdmin', deleted: { $ne: true } };
      } else if (targetAudience === 'active') {
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        userQuery = { lastLogin: { $gte: sevenDaysAgo }, deleted: { $ne: true } };
      } else {
        const roleMap = { members: 'Member', leaders: 'UnitLeader', ministry: 'MinistryAdmin' };
        const role = roleMap[targetAudience];
        if (role) userQuery = { activeRole: role, deleted: { $ne: true } };
      }
    }
    console.log('[createAnnouncement] userQuery:', userQuery);

    const recipients = await User.find(userQuery).select('_id').lean();
    console.log('[createAnnouncement] recipients count:', recipients.length);
    if (recipients && recipients.length) {
      const notifications = recipients.map(u => ({
        user: u._id,
        type: 'announcement',
        title: pushPayload.title,
        body: pushPayload.body,
        data: { announcementId: a._id.toString() }
      }));
      await Notification.insertMany(notifications);
      console.log('[createAnnouncement] notifications created:', notifications.length);
    } else {
      console.log('[createAnnouncement] no recipients found');
    }
  } catch (err) {
    console.error('[createAnnouncement] failed to persist notifications', err && err.stack ? err.stack : err);
  }

  res.json({ ok: true, announcement: a });
}
async function listAnnouncements(req, res) {
  const list = await Announcement.find().sort({ pinned: -1, createdAt: -1 }).limit(200);
  res.json({ ok: true, announcements: list });
}
async function updateAnnouncement(req, res) {
  const { id } = req.params;
  const update = req.body || {};
  if (update.message && !update.body) update.body = update.message;
  const a = await Announcement.findByIdAndUpdate(id, update, { new: true });
  if (!a) return res.status(404).json({ ok: false, error: 'Not found' });
  res.json({ ok: true, announcement: a });
}
async function deleteAnnouncement(req, res) {
  try {
    const { id } = req.params;
    console.log('[deleteAnnouncement] Attempting to delete announcement with id:', id);

    const del = await Announcement.findByIdAndDelete(id);
    if (!del) {
      console.warn('[deleteAnnouncement] Announcement not found:', id);
      return res.status(404).json({ ok: false, error: 'Announcement not found' });
    }

    console.log('[deleteAnnouncement] Successfully deleted announcement:', id);
    res.json({ ok: true });
  } catch (error) {
    console.error('[deleteAnnouncement] Error:', error);
    // Handle invalid ObjectId format gracefully
    if (error.name === 'CastError' && error.kind === 'ObjectId') {
      return res.status(404).json({ ok: false, error: 'Announcement not found' });
    }
    res.status(500).json({ ok: false, error: 'Internal server error', details: error.message });
  }
}
module.exports = { createAnnouncement, listAnnouncements, updateAnnouncement, deleteAnnouncement };
