const Testimony = require('../models/Testimony');

function resolveActiveUnit(user){
  if(!user) return null;
  const active = user.activeRole;
  if(!active) return null;
  const roleObj = (user.roles||[]).find(r=>r.role===active && r.unit);
  return roleObj ? roleObj.unit : null;
}

async function submitTestimony(req, res) {
  const { title, body, unitId } = req.body;
  const user = req.user;
  const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
  let unit = resolveActiveUnit(user);
  if(isSuper && unitId) unit = unitId;
  const t = await Testimony.create({ user: req.user._id, title, body, approved: false, unit });
  res.json({ ok: true, testimony: t });
}
async function listTestimonies(req, res) {
  const user = req.user;
  const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
  let unitId = resolveActiveUnit(user);
  if(isSuper && req.query.unitId) unitId = req.query.unitId;
  let q = unitId ? { unit: unitId } : {};
  if (!isSuper) q = { ...q, $or: [{ approved: true }, { user: req.user._id }] };
  const list = await Testimony.find(q).sort({ createdAt: -1 });
  res.json({ testimonies: list });
}
module.exports = { submitTestimony, listTestimonies };
