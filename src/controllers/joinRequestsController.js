const JoinRequest = require('../models/JoinRequest');
const Unit = require('../models/Unit');
const User = require('../models/User');
const Church = require('../models/Church');
const Notification = require('../models/Notification');
const { sendPushToUsers } = require('../utils/push');

// POST /api/join-requests { targetChurch?, targetUnit?, requestedRole }
async function createJoinRequest(req,res){
  try{
    const user = req.user;
    if(!user) return res.status(401).json({ ok:false, message:'Unauthorized' });
  const { targetChurch, targetUnit, targetMinistry, requestedRole } = req.body || {};
  if(!requestedRole) return res.status(400).json({ ok:false, message:'requestedRole required' });
    // Pre-checks: prevent duplicate/pending requests and membership
    // Check unit membership if targetUnit provided
    if (targetUnit) {
      const unitDoc = await Unit.findById(targetUnit).select('leaders members church ministryName');
      if (unitDoc) {
        const isLeader = Array.isArray(unitDoc.leaders) && unitDoc.leaders.map(String).includes(String(user._id));
        const isMember = Array.isArray(unitDoc.members) && unitDoc.members.map(String).includes(String(user._id));
        if (isLeader || isMember) {
          return res.status(400).json({ ok: false, alreadyMember: true, message: 'You are already a member or leader of this unit' });
        }
      }
    }
    // Check ministry-level membership if targetMinistry provided (and no unit check matched)
    if (targetMinistry && !targetUnit) {
      const churchDoc = await Church.findOne({ 'ministries._id': targetMinistry }).select('_id ministries');
      const matched = churchDoc && Array.isArray(churchDoc.ministries) ? churchDoc.ministries.find(m => String(m._id) === String(targetMinistry)) : null;
      const ministryName = matched ? matched.name : null;
      if (ministryName) {
        const already = (user.roles || []).some(r => r.role === 'Member' && r.church && String(r.church) === String(churchDoc._id) && r.ministryName === ministryName);
        if (already) return res.status(400).json({ ok: false, alreadyMember: true, message: 'You are already a member of this ministry' });
      }
    }

    // Check for existing pending join request for same target (unit or ministry)
    const pendingQuery = { user: user._id, status: 'pending' };
    if (targetUnit) pendingQuery.targetUnit = targetUnit;
    else if (targetMinistry) pendingQuery.targetMinistry = targetMinistry;
    else if (targetChurch) pendingQuery.targetChurch = targetChurch;
    const existingPending = await JoinRequest.findOne(pendingQuery).lean();
    if (existingPending) return res.status(400).json({ ok: false, pending: true, message: 'You already have a pending join request for this target' });

    // Persist request (support ministry-targeted requests)
    const jr = await JoinRequest.create({ user: user._id, targetChurch: targetChurch || null, targetUnit: targetUnit || null, targetMinistry: targetMinistry || null, requestedRole });

    // Determine recipients: if requesting Member -> notify unit leaders of targetUnit; if UnitLeader -> notify church superadmins
    let recipients = [];
    // If targetUnit provided, notify unit leaders for member join requests (highest priority)
    if(requestedRole === 'Member' && targetUnit){
      const unit = await Unit.findById(targetUnit).select('leaders');
      if(unit && Array.isArray(unit.leaders) && unit.leaders.length) recipients = unit.leaders.map(String);
    }
    // If no recipients yet, prefer ministry admins when targetMinistry provided
    if(recipients.length === 0 && targetMinistry){
      const churchDoc = await Church.findOne({ 'ministries._id': targetMinistry }).select('name ministries');
      if(churchDoc && Array.isArray(churchDoc.ministries) && churchDoc.ministries.length){
        const matched = churchDoc.ministries[0];
        const ministryName = matched.name;
        // Find MinistryAdmin users for that church and ministryName
        const admins = await User.find({ 'roles.role': 'MinistryAdmin', 'roles.church': churchDoc._id, 'roles.ministryName': ministryName }).select('_id');
        recipients = admins.map(a => String(a._id));
      }
    }
    // Fallback: notify SuperAdmins for the target church (also include multi superadmins)
    if(recipients.length === 0){
      const q = { 'roles.role': 'SuperAdmin' };
      if(targetChurch) q.$or = [ { church: targetChurch }, { multi: true } ];
      const admins = await User.find(q).select('_id');
      recipients = admins.map(a => String(a._id));
    }
    // Compose push payload
    const title = 'Membership request';
  const body = targetMinistry ? `${user.firstName || ''} ${user.surname || ''} requested to join ministry` : `${user.firstName || ''} ${user.surname || ''} requested to join${targetUnit ? ' unit' : ' church'}`;
    // Create persistent in-app notifications for recipients (best-effort)
    let notifications = [];
    if(recipients.length){
      const docs = recipients.map(rid => ({
        user: rid,
        type: 'joinRequest',
        title,
        body,
        data: { requestId: jr._id, requestedRole, targetChurch, targetUnit, targetMinistry }
      }));
      try{
        notifications = await Notification.insertMany(docs);
      }catch(e){
        // non-fatal — continue with push/socket
        console.warn('Failed to persist notifications', e.message);
      }
    }

    // Send push (best-effort)
    if(recipients.length){
      sendPushToUsers(recipients, { title, body, data: { type: 'joinRequest', id: jr._id } }).catch(()=>{});
    }

    // Also emit socket event to online approvers (if socket infra present)
    try{
      const app = req.app; const io = app.get('io'); const online = app.get('onlineUsers') || {};
      if(io && recipients.length){
        recipients.forEach(rid => {
          const sid = online[rid];
          if(sid) {
            // include notificationId if created
            const note = (notifications && notifications.length) ? notifications.find(n => String(n.user) === String(rid)) : null;
            io.to(sid).emit('joinRequest', { requestId: jr._id, notificationId: note ? note._id : null, from: { _id: user._id, firstName: user.firstName, surname: user.surname }, requestedRole, targetChurch, targetUnit, targetMinistry });
          }
        });
      }
    }catch(e){}

    return res.json({ ok:true, request: jr, notified: recipients.length });
  }catch(e){
    console.error('createJoinRequest error', e);
    return res.status(500).json({ ok:false, message:'Failed to create join request', error: e.message });
  }
}

// Helper checks
function isSuperAdminActor(actor){
  return (actor.roles||[]).some(r=>r.role==='SuperAdmin') || actor.activeRole==='SuperAdmin';
}

function isMinistryAdminActor(actor){
  return (actor.roles||[]).some(r=>r.role==='MinistryAdmin') || actor.activeRole==='MinistryAdmin';
}

// POST /api/join-requests/:id/approve
async function approveJoinRequest(req, res){
  try{
    const actor = req.user;
    if(!actor) return res.status(401).json({ ok:false, message:'Unauthorized' });
    const id = req.params.id;
    const jr = await JoinRequest.findById(id);
    if(!jr) return res.status(404).json({ ok:false, message:'Join request not found' });
    if(jr.status && jr.status !== 'pending') return res.status(400).json({ ok:false, message:'Request not pending' });

  const requestedRole = jr.requestedRole;
  const targetUnit = jr.targetUnit;
  const targetChurch = jr.targetChurch;
  const targetMinistry = jr.targetMinistry;

    const isSuperAdmin = isSuperAdminActor(actor);
    const isMultiSuperAdmin = isSuperAdmin && !!actor.multi;
    const isMinistryAdmin = isMinistryAdminActor(actor);

    // Authorization rules
    let allowed = false;
    // If this request targets a ministry, allow MinistryAdmin for that ministry to approve
    if(targetMinistry){
      const churchDoc = await Church.findOne({ 'ministries._id': targetMinistry }).select('ministries _id');
      const matchedMinistry = churchDoc && churchDoc.ministries && churchDoc.ministries.length ? churchDoc.ministries[0] : null;
      const ministryName = matchedMinistry ? matchedMinistry.name : null;
      if(isSuperAdmin){
        if(isMultiSuperAdmin) allowed = true;
        else if(actor.church && targetChurch && String(actor.church) === String(targetChurch)) allowed = true;
      }
      if(isMinistryAdmin){
        const adminRole = (actor.roles||[]).find(r=>r.role==='MinistryAdmin');
        if(adminRole && adminRole.church && String(adminRole.church) === String(targetChurch) && adminRole.ministryName === ministryName) allowed = true;
      }
    } else if(requestedRole === 'Member' && targetUnit){
      // unit leaders of the unit or superadmin/ministry admin for the church
      const unit = await Unit.findById(targetUnit).select('leaders church');
      if(!unit) return res.status(404).json({ ok:false, message:'Target unit not found' });
      if(unit.leaders.map(String).includes(String(actor._id))) allowed = true;
      if(isSuperAdmin){
        if(isMultiSuperAdmin) allowed = true;
        else if(actor.church && String(actor.church) === String(unit.church)) allowed = true;
      }
      if(isMinistryAdmin){
        const adminRole = (actor.roles||[]).find(r=>r.role==='MinistryAdmin');
        if(adminRole && adminRole.church && String(adminRole.church) === String(unit.church)) allowed = true;
      }
    } else {
      // UnitLeader or other role approvals: require SuperAdmin or MinistryAdmin for that church
      if(isSuperAdmin){
        if(isMultiSuperAdmin) allowed = true;
        else if(actor.church && targetChurch && String(actor.church) === String(targetChurch)) allowed = true;
      }
      if(isMinistryAdmin){
        const adminRole = (actor.roles||[]).find(r=>r.role==='MinistryAdmin');
        if(adminRole && adminRole.church && targetChurch && String(adminRole.church) === String(targetChurch)) allowed = true;
      }
    }

    if(!allowed) return res.status(403).json({ ok:false, message:'Not authorized to approve this request' });

    // Apply approval: update join request
    jr.status = 'approved';
    jr.approvedBy = actor._id;
    jr.approvedAt = new Date();
    await jr.save();

    // Assign role / add to unit or ministry role
    const targetUser = await User.findById(jr.user);
    if(targetUser){
      if(targetMinistry && requestedRole === 'Member'){
        // find ministry details
        const churchDoc = await Church.findOne({ 'ministries._id': targetMinistry }).select('_id ministries');
        const matched = churchDoc && churchDoc.ministries && churchDoc.ministries.length ? churchDoc.ministries[0] : null;
        const ministryName = matched ? matched.name : null;
        const churchId = churchDoc ? churchDoc._id : null;
        const has = (targetUser.roles||[]).some(r=> r.role === 'Member' && r.church && String(r.church) === String(churchId) && r.ministryName === ministryName);
        if(!has) targetUser.roles.push({ role:'Member', church: churchId, ministryName });
        await targetUser.save();
        // Note: ministries are subdocuments; we don't maintain member list on Church model here
      } else if(requestedRole === 'Member' && targetUnit){
        // add role to user if not present
        const has = (targetUser.roles||[]).some(r=> r.role === 'Member' && r.unit && String(r.unit) === String(targetUnit));
        if(!has) targetUser.roles.push({ role:'Member', unit: targetUnit });
        await targetUser.save();
        // add to unit.members
        await Unit.updateOne({ _id: targetUnit }, { $addToSet: { members: targetUser._id } });
          // Set active role/unit so user's dashboard reflects the joined unit immediately
          try{
            targetUser.activeRole = 'Member';
            targetUser.activeUnitId = targetUnit;
            await targetUser.save();
          }catch(e){ console.warn('[approveJoinRequest] failed to set activeRole/activeUnit', e.message); }
      } else if(requestedRole === 'UnitLeader' && targetUnit){
        const has = (targetUser.roles||[]).some(r=> r.role === 'UnitLeader' && r.unit && String(r.unit) === String(targetUnit));
        if(!has) targetUser.roles.push({ role:'UnitLeader', unit: targetUnit, church: targetChurch || null });
        await targetUser.save();
        await Unit.updateOne({ _id: targetUnit }, { $addToSet: { leaders: targetUser._id } });
          // Promote user's activeRole to UnitLeader for this unit
          try{
            targetUser.activeRole = 'UnitLeader';
            targetUser.activeUnitId = targetUnit;
            await targetUser.save();
          }catch(e){ console.warn('[approveJoinRequest] failed to set activeRole/activeUnit for leader', e.message); }
      }
    }

    // Notify requester
    try{
      const note = await Notification.create({ user: jr.user, type: 'joinRequestResponse', title: 'Request approved', body: `Your request to join has been approved`, data: { requestId: jr._id, status: 'approved' } });
      try{ sendPushToUsers([jr.user], { title: 'Request approved', body: 'Your join request was approved', data: { type:'joinResponse', id: jr._id } }).catch(()=>{}); }catch(e){}
    }catch(e){/* non-fatal */}

    return res.json({ ok:true, request: jr });
  }catch(e){
    console.error('approveJoinRequest error', e);
    return res.status(500).json({ ok:false, message:'Approve failed', error: e.message });
  }
}

// POST /api/join-requests/:id/reject { reason? }
async function rejectJoinRequest(req, res){
  try{
    const actor = req.user;
    if(!actor) return res.status(401).json({ ok:false, message:'Unauthorized' });
    const id = req.params.id;
    const jr = await JoinRequest.findById(id);
    if(!jr) return res.status(404).json({ ok:false, message:'Join request not found' });
    if(jr.status && jr.status !== 'pending') return res.status(400).json({ ok:false, message:'Request not pending' });

    // reuse same authorization rules as approve
    // lightweight: call approveJoinRequest's auth logic by duplicating checks
    const requestedRole = jr.requestedRole;
    const targetUnit = jr.targetUnit;
    const targetChurch = jr.targetChurch;
    const targetMinistry = jr.targetMinistry;
    const isSuperAdmin = isSuperAdminActor(actor);
    const isMultiSuperAdmin = isSuperAdmin && !!actor.multi;
    const isMinistryAdmin = isMinistryAdminActor(actor);

    let allowed = false;
    if(targetMinistry){
      const churchDoc = await Church.findOne({ 'ministries._id': targetMinistry }).select('ministries _id');
      const matchedMinistry = churchDoc && churchDoc.ministries && churchDoc.ministries.length ? churchDoc.ministries[0] : null;
      const ministryName = matchedMinistry ? matchedMinistry.name : null;
      if(isSuperAdmin){ if(isMultiSuperAdmin) allowed = true; else if(actor.church && targetChurch && String(actor.church) === String(targetChurch)) allowed = true; }
      if(isMinistryAdmin){ const adminRole = (actor.roles||[]).find(r=>r.role==='MinistryAdmin'); if(adminRole && adminRole.church && String(adminRole.church) === String(targetChurch) && adminRole.ministryName === ministryName) allowed = true; }
    } else if(requestedRole === 'Member' && targetUnit){
      const unit = await Unit.findById(targetUnit).select('leaders church');
      if(unit && unit.leaders.map(String).includes(String(actor._id))) allowed = true;
      if(isSuperAdmin){ if(isMultiSuperAdmin) allowed = true; else if(actor.church && unit && String(actor.church) === String(unit.church)) allowed = true; }
      if(isMinistryAdmin){ const adminRole = (actor.roles||[]).find(r=>r.role==='MinistryAdmin'); if(adminRole && adminRole.church && unit && String(adminRole.church) === String(unit.church)) allowed = true; }
    } else {
      if(isSuperAdmin){ if(isMultiSuperAdmin) allowed = true; else if(actor.church && targetChurch && String(actor.church) === String(targetChurch)) allowed = true; }
      if(isMinistryAdmin){ const adminRole = (actor.roles||[]).find(r=>r.role==='MinistryAdmin'); if(adminRole && adminRole.church && targetChurch && String(adminRole.church) === String(targetChurch)) allowed = true; }
    }
    if(!allowed) return res.status(403).json({ ok:false, message:'Not authorized to reject this request' });

    jr.status = 'rejected';
    jr.rejectedBy = actor._id;
    jr.rejectedAt = new Date();
    jr.rejectionReason = req.body.reason || null;
    await jr.save();

    try{
      const note = await Notification.create({ user: jr.user, type: 'joinRequestResponse', title: 'Request rejected', body: `Your request was rejected`, data: { requestId: jr._id, status: 'rejected', reason: jr.rejectionReason } });
      try{ sendPushToUsers([jr.user], { title: 'Request rejected', body: 'Your join request was rejected', data: { type:'joinResponse', id: jr._id } }).catch(()=>{}); }catch(e){}
    }catch(e){ }

    return res.json({ ok:true, request: jr });
  }catch(e){
    console.error('rejectJoinRequest error', e);
    return res.status(500).json({ ok:false, message:'Reject failed', error: e.message });
  }
}

module.exports = { createJoinRequest, approveJoinRequest, rejectJoinRequest };

