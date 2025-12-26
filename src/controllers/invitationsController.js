const Invitation = require('../models/Invitation');

async function createInvitation(req, res) {
  const { title, venue, description, date, time, tags } = req.body;
  const actor = req.user;

  // Get unit from user
  let unit = null;
  if (actor.activeUnitId) {
    unit = actor.activeUnitId;
  } else {
    const role = (actor.roles || []).find(r => r.role === 'UnitLeader' || r.role === 'Member');
    if (role) unit = role.unit;
  }
  if (!unit) return res.status(400).json({ ok: false, error: 'No unit associated' });

  const payload = {
    title,
    venue,
    description,
    date: date ? new Date(date) : null,
    time,
    tags: Array.isArray(tags) ? tags : [],
    createdBy: actor._id,
    unit,
    church: actor.church
  };

  const invitation = await Invitation.create(payload);
  res.json({ ok: true, invitation });
}

async function listInvitations(req, res) {
  const actor = req.user;

  // Get unit from user
  let unit = null;
  if (actor.activeUnitId) {
    unit = actor.activeUnitId;
  } else {
    const role = (actor.roles || []).find(r => r.role === 'UnitLeader' || r.role === 'Member');
    if (role) unit = role.unit;
  }

  const query = unit ? { unit } : {};
  const invitations = await Invitation.find(query).sort({ createdAt: -1 }).populate('createdBy', 'firstName surname').limit(200);
  res.json({ ok: true, invitations });
}

async function updateInvitation(req, res) {
  const { id } = req.params;
  const update = req.body || {};
  if (update.date) update.date = new Date(update.date);
  const invitation = await Invitation.findByIdAndUpdate(id, update, { new: true });
  if (!invitation) return res.status(404).json({ ok: false, error: 'Not found' });
  res.json({ ok: true, invitation });
}

async function deleteInvitation(req, res) {
  const { id } = req.params;
  const invitation = await Invitation.findByIdAndDelete(id);
  if (!invitation) return res.status(404).json({ ok: false, error: 'Not found' });
  res.json({ ok: true });
}

module.exports = { createInvitation, listInvitations, updateInvitation, deleteInvitation };