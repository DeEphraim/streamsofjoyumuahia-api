const Invite = require('../models/Invite');
const Unit = require('../models/Unit');

function resolveActiveUnit(user){
  if(!user) return null;
  const active = user.activeRole;
  if(!active) return null;
  const roleObj = (user.roles||[]).find(r=>r.role===active && r.unit);
  return roleObj ? roleObj.unit : null;
}

async function createInvite(req,res){
  try {
    const { name, phone, gender, ageRange, method, note, date, unitId: sentUnitId } = req.body || {};
    if(!name) return res.status(400).json({ ok:false, message:'name required' });
    const unitId = sentUnitId || resolveActiveUnit(req.user);
    if(!unitId) return res.status(400).json({ ok:false, message:'Active role unit required to create invite' });
    const invitedAt = date ? new Date(date) : new Date();
    const invite = await Invite.create({ name, phone, gender, ageRange, method, note, invitedBy: req.user._id, unit: unitId, invitedAt });
    return res.json({ ok:true, invite });
  } catch(e){
    console.error('createInvite error', e);
    return res.status(500).json({ ok:false, message:'Failed to create invite', error: e.message });
  }
}

async function listInvites(req,res){
  try {
    let { scope='mine', q='', unitId } = req.query || {};
    scope = String(scope).toLowerCase();
    const user = req.user;
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
    const leaderUnits = (user.roles||[]).filter(r=>r.role==='UnitLeader' && r.unit).map(r=>String(r.unit));
    const activeUnit = resolveActiveUnit(user);

    let filter = {};
    if(isSuper){
      if(scope==='unit'){
        if(unitId){ filter.unit = unitId; }
      } else { // mine
        filter.invitedBy = user._id;
      }
    } else if(leaderUnits.length){ // unit leader
      if(scope==='unit'){
        filter.unit = { $in: leaderUnits };
      } else {
        filter.invitedBy = user._id;
      }
    } else { // member
      if(scope==='unit'){
        if(activeUnit) filter.unit = activeUnit;
        else filter.invitedBy = user._id; // fallback
      } else {
        filter.invitedBy = user._id;
      }
    }

    if(q){
      const rx = new RegExp(q, 'i');
      filter.$or = [{ name: rx }, { phone: rx }];
    }

    const invites = await Invite.find(filter).sort({ invitedAt: -1 }).limit(500);
    return res.json({ ok:true, invites });
  } catch(e){
    console.error('listInvites error', e);
    return res.status(500).json({ ok:false, message:'Failed to list invites', error: e.message });
  }
}

async function updateInvite(req,res){
  try {
    const { id } = req.params;
    const { name, phone, gender, ageRange, method, note, date } = req.body || {};
    const user = req.user;
    const invite = await Invite.findById(id);
    if(!invite) return res.status(404).json({ ok:false, message:'Invite not found' });
    // check permission: only invitedBy or super can update
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin' || r.role==='MinistryAdmin') || user.activeRole==='SuperAdmin' || user.activeRole==='MinistryAdmin';
    if(!isSuper && String(invite.invitedBy) !== String(user._id)) return res.status(403).json({ ok:false, message:'Not authorized' });
    const updateData = { name, phone, gender, ageRange, method, note };
    if(date) updateData.invitedAt = new Date(date);
    await Invite.findByIdAndUpdate(id, updateData);
    const updated = await Invite.findById(id);
    return res.json({ ok:true, invite: updated });
  } catch(e){
    console.error('updateInvite error', e);
    return res.status(500).json({ ok:false, message:'Failed to update invite', error: e.message });
  }
}

async function deleteInvite(req,res){
  try {
    const { id } = req.params;
    const user = req.user;
    const invite = await Invite.findById(id);
    if(!invite) return res.status(404).json({ ok:false, message:'Invite not found' });
    // check permission
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
    if(!isSuper && String(invite.invitedBy) !== String(user._id)) return res.status(403).json({ ok:false, message:'Not authorized' });
    await Invite.findByIdAndDelete(id);
    return res.json({ ok:true, message:'Invite deleted' });
  } catch(e){
    console.error('deleteInvite error', e);
    return res.status(500).json({ ok:false, message:'Failed to delete invite', error: e.message });
  }
}

module.exports = { createInvite, listInvites, updateInvite, deleteInvite };
