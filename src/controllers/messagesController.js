const Message = require('../models/Message');
const { createMessageWithDedup } = require('../utils/messageUtils');
const User = require('../models/User');
const Unit = require('../models/Unit');
const cloudinary = require('cloudinary').v2;
const { sendPushToUsers } = require('../utils/push');
const Notification = require('../models/Notification');

// POST /api/messages  { toUserId?, toUnitId?, subject?, text?, attachments? }
async function sendMessage(req, res) {
  try {
    console.log('[sendMessage] incoming', { body: req.body, from: req.user && req.user._id });
    const { toUserId, toUnitId, subject='', text='', attachments=[] } = req.body || {};
    if (!toUserId && !toUnitId) return res.status(400).json({ ok:false, message: 'toUserId or toUnitId required' });
    if (!text && (!attachments || attachments.length===0)) return res.status(400).json({ ok:false, message:'text or attachments required' });
    const from = req.user._id;

    let payload = { from, subject: String(subject||''), text: String(text||''), attachments: Array.isArray(attachments)? attachments: [] };
    let recipients = [];

    if (toUserId) {
      const toUser = await User.findById(toUserId);
      if (!toUser) return res.status(404).json({ ok:false, message:'Recipient not found' });
      payload.to = toUserId;
      recipients = [ String(toUserId) ];
    }
    if (toUnitId) {
      const unit = await Unit.findById(toUnitId).select('leaders members');
      if (!unit) return res.status(404).json({ ok:false, message:'Unit not found' });
      payload.toUnit = unit._id;
      recipients = [ ...new Set([ ...unit.leaders.map(x=>String(x)), ...unit.members.map(x=>String(x)) ]) ];
    }

  let msg;
  try {
    msg = await Message.create(payload);
  } catch (createErr) {
    console.error('[sendMessage] Message.create failed', createErr && createErr.stack ? createErr.stack : createErr);
    return res.status(500).json({ ok:false, message:'Failed to persist message', error: createErr.message || String(createErr) });
  }

    // Deliver in realtime to all recipients connected (using scalable room-based approach)
    const io = req.app.get('io');
    if (io && recipients.length) {
      console.log('[sendMessage] emitting to rooms for recipients', { recipients });
      recipients.forEach(rid => {
        io.to(rid).emit('message', { message: msg });
      });
    }
    // Push notification to recipients (direct only for now) and persist Notification
    try {
      if (recipients && recipients.length) {
        const fromUser = await User.findById(from).select('firstName surname');
        const title = fromUser ? `${fromUser.firstName} ${fromUser.surname}`.trim() : 'New message';
        const preview = (text||'').slice(0, 80);
        // Persist a Notification for direct messages to the recipient(s)
        try {
          if (toUserId) {
            // single recipient
            await Notification.create({
              user: toUserId,
              type: 'message',
              title,
              body: preview || 'Sent you a message',
              data: { type: 'message', conversation: { scope: 'user', id: String(from) }, messageId: String(msg._id) }
            });
          } else if (toUnitId) {
            // create notifications for each recipient (best-effort)
            const notifs = recipients.map(rid => ({ user: rid, type: 'message', title, body: preview || 'Sent a message to your unit', data: { type:'message', conversation: { scope: 'unit', id: String(toUnitId) }, messageId: String(msg._id) } }));
            if(notifs.length) await Notification.insertMany(notifs);
          }
        } catch (notifErr) {
          console.error('[sendMessage] Notification.persist failed', notifErr && notifErr.stack ? notifErr.stack : notifErr);
        }

        // send push with conversation deep-link info
        const pushRes = await sendPushToUsers(recipients, { title, body: preview || 'Sent you a message', data: { type:'message', conversation: toUserId ? { scope:'user', id: String(from) } : { scope:'unit', id: String(toUnitId || '') }, messageId: String(msg._id) }, notificationType: 'message' });
        if (pushRes && pushRes.ok===false) console.warn('[sendMessage] sendPushToUsers returned error', pushRes);
      }
    } catch(pushErr) {
      console.error('[sendMessage] sendPushToUsers failed', pushErr && pushErr.stack ? pushErr.stack : pushErr);
    }
    return res.json({ ok:true, message: msg });
  } catch (e) {
    console.error('[sendMessage] Unhandled error', e && e.stack ? e.stack : e);
    return res.status(500).json({ ok:false, message:'Failed to send message', error: e && e.message ? e.message : String(e) });
  }
}

// GET /api/messages/conversations  -> list latest per conversation (user or unit), with unread counts
async function listConversations(req, res){
  try {
    console.log('[listConversations] start for user:', req.user._id);
    const me = String(req.user._id);
    const churchId = req.user.church && mongoose.Types.ObjectId.isValid(String(req.user.church)) ? String(req.user.church) : null;
    console.log('[listConversations] churchId:', churchId);
    // Fetch recent messages involving the user (direct) or their units (group)
    // For group visibility we include any message to a unit the user belongs to; SuperAdmin and MinistryAdmin can see within church scope
    const mongoose = require('mongoose');
    const myRoleUnits = (req.user.roles||[]).filter(r=>['UnitLeader','Member'].includes(r.role) && r.unit && mongoose.Types.ObjectId.isValid(String(r.unit))).map(r=>String(r.unit));
    console.log('[listConversations] myRoleUnits:', myRoleUnits);
    const isSuper = (req.user.roles||[]).some(r=>r.role==='SuperAdmin') || req.user.activeRole==='SuperAdmin';
    const isMinAdmin = (req.user.roles||[]).some(r=>r.role==='MinistryAdmin') || req.user.activeRole==='MinistryAdmin';
    console.log('[listConversations] isSuper:', isSuper, 'isMinAdmin:', isMinAdmin);

    let unitFilter = { _id: { $in: myRoleUnits } };
    if ((isSuper || isMinAdmin) && churchId) {
      // Include all units within the same church for admins
      const Unit = require('../models/Unit');
      const churchUnits = await Unit.find({ church: churchId }).select('_id');
      unitFilter = { _id: { $in: churchUnits.map(u=>String(u._id)) } };
    }
    console.log('[listConversations] unitFilter:', unitFilter);
    const units = await Unit.find(unitFilter).select('_id name').lean();
    console.log('[listConversations] units found:', units.length);
    const unitIds = units.map(u=>String(u._id));
    console.log('[listConversations] unitIds:', unitIds);

    const msgs = await Message.find({
      $or: [
        { to: me },
        { from: me },
        { toUnit: { $in: unitIds } }
      ],
      deletedFor: { $ne: req.user._id }
    })
    .sort({ createdAt: -1 })
    .limit(500)
    .populate('from', 'firstName middleName surname profile.avatar')
    .populate('to', 'firstName middleName surname profile.avatar')
    .populate('toUnit', 'name')
    .lean();

    // Collate to conversations: key by userId or unitId
    const map = new Map();
    for(const m of msgs){
      let key;
      if (m.toUnit) {
        key = `unit:${m.toUnit._id}`;
      } else {
        // Direct message
        const fromId = m.from ? String(m.from._id) : null;
        const toId = m.to ? String(m.to._id) : null;
        if (fromId === me) {
          key = toId ? `user:${toId}` : null;
        } else {
          key = fromId ? `user:${fromId}` : null;
        }
        if (!key) continue; // skip if both from and to are null
      }
      if (!key) continue;
      const entry = map.get(key) || { latest: null, unread: 0, peer: null, isUnit: !!m.toUnit };
      if(!entry.latest) entry.latest = m; // first one since sorted desc
      // unread: messages not sent by me and not in readBy
      const fromId = m.from ? String(m.from._id) : null;
      if (fromId && fromId !== me && !(m.readBy||[]).map(String).includes(me)) entry.unread += 1;
      // peer data
      if (m.toUnit) {
        entry.peer = { _id: m.toUnit._id, name: m.toUnit.name };
      } else {
        const fromId = m.from ? String(m.from._id) : null;
        const toId = m.to ? String(m.to._id) : null;
        entry.peer = (fromId !== me && m.from) ? m.from : m.to;
      }
      map.set(key, entry);
    }
    const conversations = Array.from(map.entries()).map(([id, v])=> ({ id, latest: v.latest, unread: v.unread, peer: v.peer, isUnit: v.isUnit }));
    console.log('[listConversations] conversations:', conversations.length);
    return res.json({ ok:true, conversations });
  } catch(e){
    console.error('listConversations error', e && e.stack ? e.stack : e);
    return res.status(500).json({ ok:false, message:'Failed to load conversations', error:e && e.message ? e.message : String(e) });
  }
}

// GET /api/messages/conversation/user/:userId
// GET /api/messages/conversation/unit/:unitId
async function fetchConversation(req, res){
  try {
    const me = String(req.user._id);
    const { scope, id } = req.params; // scope 'user' or 'unit'
    const { limit = 50, before } = req.query; // for pagination
    const mongoose = require('mongoose');

    // --- Validation ---
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ ok:false, message: 'Invalid conversation id' });
    }
    const nLimit = Math.min(parseInt(limit, 10) || 50, 100); // max 100 per page

    // --- Authorization & Filter Setup ---
    let filter = {};
    if (scope === 'user') {
      filter = { $or: [ { from: me, to: id }, { from: id, to: me } ] };
    } else if (scope === 'unit') {
      const unit = await Unit.findById(id).select('church leaders members');
      if(!unit) return res.status(404).json({ ok:false, message:'Unit not found' });
      const inUnit = [...unit.leaders.map(String), ...unit.members.map(String)].includes(me);
      const sameChurch = req.user.church && String(req.user.church)===String(unit.church);
      const isAdmin = (req.user.roles||[]).some(r=>['SuperAdmin','MinistryAdmin'].includes(r.role)) || ['SuperAdmin','MinistryAdmin'].includes(req.user.activeRole);
      if(!inUnit && !(isAdmin && sameChurch)) return res.status(403).json({ ok:false, message:'Forbidden' });
      filter = { toUnit: id };
    } else {
      return res.status(400).json({ ok:false, message:'Invalid scope' });
    }

    // Add pagination cursor to filter
    if (before) {
      filter.createdAt = { $lt: new Date(before) };
    }
    
    // --- Query ---
    let msgs;
    try {
      msgs = await Message.find({ ...filter, deletedFor: { $ne: req.user._id } })
        .sort({ createdAt: -1 }) // Get most recent first
        .limit(nLimit)
        .populate('from', 'firstName middleName surname profile.avatar')
        .populate('to', 'firstName middleName surname profile.avatar')
        .populate('replyTo', 'text from createdAt')
        .lean();
      
      // For client convenience, reverse the order so they are oldest-to-newest for easy display
      msgs.reverse();

    } catch (dbErr) {
      console.error('[fetchConversation] Message.find error', dbErr && dbErr.stack ? dbErr.stack : dbErr);
      return res.status(500).json({ ok:false, message:'Failed to query messages', error: dbErr && dbErr.message ? dbErr.message : String(dbErr) });
    }
    return res.json({ ok:true, messages: msgs });
  } catch(e){
    console.error('[fetchConversation] Unhandled error', e && e.stack ? e.stack : e);
    return res.status(500).json({ ok:false, message:'Failed to load conversation', error:e && e.message ? e.message : String(e) });
  }
}

// POST /api/messages/mark-read { scope:'user'|'unit', id }
async function markRead(req,res){
  try {
    const me = req.user._id;
    const { scope, id } = req.body || {};
    let filter = {};
    if(scope==='user') filter = { to: me, from: id };
    else if(scope==='unit') filter = { toUnit: id };
    else return res.status(400).json({ ok:false, message:'Invalid scope' });
    await Message.updateMany(filter, { $addToSet: { readBy: me } });
    return res.json({ ok:true });
  } catch(e){
    return res.status(500).json({ ok:false, message:'Failed to mark read', error:e.message });
  }
}

// DELETE /api/messages/conversation  { scope:'user'|'unit', id }
async function deleteConversation(req,res){
  try {
    const me = req.user && req.user._id;
    // Accept data from body or query (some clients may send delete body differently)
    let { scope, id } = req.body || {};
    if ((!scope || !id) && req.query) {
      scope = scope || req.query.scope;
      id = id || req.query.id;
    }
    // last resort: try url param (not used currently)
    if(!scope || !id) {
      console.error('[deleteConversation] missing scope/id', { user: me, body: req.body, query: req.query });
      return res.status(400).json({ ok:false, message:'scope and id required' });
    }
    const mongoose = require('mongoose');
    if(!mongoose.Types.ObjectId.isValid(String(id))) {
      console.error('[deleteConversation] invalid id', { user: me, scope, id });
      return res.status(400).json({ ok:false, message:'Invalid id' });
    }
    let filter = {};
    if(scope==='user') filter = { $or: [ { from: me, to: id }, { from: id, to: me } ] };
    else if(scope==='unit') filter = { toUnit: id };
    else {
      console.error('[deleteConversation] invalid scope', { user: me, scope, id });
      return res.status(400).json({ ok:false, message:'Invalid scope' });
    }
    try {
      await Message.updateMany(filter, { $addToSet: { deletedFor: me } });
      return res.json({ ok:true });
    } catch (updErr) {
      console.error('[deleteConversation] updateMany failed', updErr && updErr.stack ? updErr.stack : updErr, { filter });
      return res.status(500).json({ ok:false, message:'Failed to delete conversation', error: updErr && updErr.message ? updErr.message : String(updErr) });
    }
  } catch(e){
    return res.status(500).json({ ok:false, message:'Failed to delete conversation', error:e.message });
  }
}

// DELETE /api/messages/:id  -> deletes a single message authored by the requester; also removes attachments from cloudinary when possible
async function deleteMessage(req, res){
  try{
    const me = String(req.user._id);
    const { id } = req.params;
    const msg = await Message.findById(id);
    if(!msg) return res.status(404).json({ ok:false, message:'Message not found' });
    if(String(msg.from) !== me){
      // allow admins of same church to delete group messages to that unit (optional). For now restrict to author only
      return res.status(403).json({ ok:false, message:'Only the author can delete this message' });
    }
    // best-effort cleanup of attachments
    if(Array.isArray(msg.attachments)){
      for(const a of msg.attachments){
        if(a.publicId){
          try{ await cloudinary.uploader.destroy(a.publicId, { resource_type: (a.resourceType||'image') }); }catch(e){ /* ignore */ }
        }
      }
    }
    await msg.deleteOne();
    return res.json({ ok:true });
  }catch(e){
    return res.status(500).json({ ok:false, message:'Failed to delete message', error:e.message });
  }
}

// POST /api/messages/:id/reactions { emoji }
async function addReaction(req, res){
  try{
    const me = req.user._id;
    const { id } = req.params;
    const { emoji } = req.body || {};
    if(!emoji) return res.status(400).json({ ok:false, message:'emoji required' });
    const msg = await Message.findById(id);
    if(!msg) return res.status(404).json({ ok:false, message:'Message not found' });
    let found = msg.reactions.find(r=>r.emoji===emoji);
    if(!found){
      msg.reactions.push({ emoji, users: [me] });
    }else{
      if(!found.users.map(String).includes(String(me))) found.users.push(me);
    }
    await msg.save();
    return res.json({ ok:true, reactions: msg.reactions });
  }catch(e){
    return res.status(500).json({ ok:false, message:'Failed to add reaction', error:e.message });
  }
}

// DELETE /api/messages/:id/reactions { emoji }
async function removeReaction(req, res){
  try{
    const me = req.user._id;
    const { id } = req.params;
    const { emoji } = req.body || {};
    if(!emoji) return res.status(400).json({ ok:false, message:'emoji required' });
    const msg = await Message.findById(id);
    if(!msg) return res.status(404).json({ ok:false, message:'Message not found' });
    const found = msg.reactions.find(r=>r.emoji===emoji);
    if(found){
      found.users = found.users.filter(u => String(u) !== String(me));
      if(found.users.length===0){
        msg.reactions = msg.reactions.filter(r=>r.emoji!==emoji);
      }
      await msg.save();
    }
    return res.json({ ok:true, reactions: msg.reactions });
  }catch(e){
    return res.status(500).json({ ok:false, message:'Failed to remove reaction', error:e.message });
  }
}

// POST /api/messages/:id/reply { text?, attachments? }
async function replyMessage(req, res) {
  try {
    console.log('[replyMessage] incoming', { params: req.params, body: req.body, from: req.user && req.user._id });
    const { id: replyToId } = req.params;
    const { text='', attachments=[] } = req.body || {};
    if (!text && (!attachments || attachments.length===0)) return res.status(400).json({ ok:false, message:'text or attachments required' });

    const me = req.user._id;
    const mongoose = require('mongoose');
    if (!replyToId || !mongoose.Types.ObjectId.isValid(replyToId)) {
      return res.status(400).json({ ok:false, message: 'Invalid replyTo message id' });
    }

    // Fetch the parent message to validate and inherit conversation scope
    const parentMsg = await Message.findById(replyToId).populate('toUnit', 'leaders members church');
    if (!parentMsg) return res.status(404).json({ ok:false, message:'Parent message not found' });

    // Check if user has access to this conversation (similar to fetchConversation)
    let hasAccess = false;
    if (parentMsg.to) {
      // Direct message
      hasAccess = String(parentMsg.from) === String(me) || String(parentMsg.to) === String(me);
    } else if (parentMsg.toUnit) {
      // Unit message
      const unit = parentMsg.toUnit;
      const inUnit = [...unit.leaders.map(String), ...unit.members.map(String)].includes(String(me));
      const sameChurch = req.user.church && String(req.user.church) === String(unit.church);
      const isAdmin = (req.user.roles || []).some(r => ['SuperAdmin','MinistryAdmin'].includes(r.role)) || ['SuperAdmin','MinistryAdmin'].includes(req.user.activeRole);
      hasAccess = inUnit || (isAdmin && sameChurch);
    }
    if (!hasAccess) return res.status(403).json({ ok:false, message:'Forbidden: no access to this conversation' });

    const from = me;
    let payload = {
      from,
      replyTo: replyToId,
      subject: '', // replies don't have subject
      text: String(text || ''),
      attachments: Array.isArray(attachments) ? attachments : []
    };

    // Inherit conversation scope from parent
    if (parentMsg.to) {
      payload.to = parentMsg.to;
    } else if (parentMsg.toUnit) {
      payload.toUnit = parentMsg.toUnit._id;
    }

    // Determine recipients (same as parent conversation)
    let recipients = [];
    if (parentMsg.to) {
      recipients = [String(parentMsg.to)];
    } else if (parentMsg.toUnit) {
      recipients = [...new Set([...parentMsg.toUnit.leaders.map(x => String(x)), ...parentMsg.toUnit.members.map(x => String(x))])];
    }

    let msg;
    try {
      msg = await Message.create(payload);
    } catch (createErr) {
      console.error('[replyMessage] Message.create failed', createErr && createErr.stack ? createErr.stack : createErr);
      return res.status(500).json({ ok:false, message:'Failed to persist reply', error: createErr.message || String(createErr) });
    }

    // Deliver in realtime to all recipients connected (using scalable room-based approach)
    const io = req.app.get('io');
    if (io && recipients.length) {
      console.log('[replyMessage] emitting to rooms for recipients', { recipients });
      recipients.forEach(rid => {
        io.to(rid).emit('message', { message: msg });
      });
    }

    // Push notification to recipients and persist Notification
    try {
      if (recipients && recipients.length) {
        const fromUser = await User.findById(from).select('firstName surname');
        const title = fromUser ? `${fromUser.firstName} ${fromUser.surname}`.trim() : 'New reply';
        const preview = (text || '').slice(0, 80);
        // Persist a Notification for replies
        try {
          if (parentMsg.to) {
            // direct reply
            await Notification.create({
              user: parentMsg.to,
              type: 'message',
              title,
              body: preview || 'Replied to your message',
              data: { type: 'message', conversation: { scope: 'user', id: String(parentMsg.from === me ? parentMsg.to : parentMsg.from) }, messageId: String(msg._id) }
            });
          } else if (parentMsg.toUnit) {
            // reply to unit
            const notifs = recipients.map(rid => ({
              user: rid,
              type: 'message',
              title,
              body: preview || 'Replied in your unit',
              data: { type: 'message', conversation: { scope: 'unit', id: String(parentMsg.toUnit._id) }, messageId: String(msg._id) }
            }));
            if (notifs.length) await Notification.insertMany(notifs);
          }
        } catch (notifErr) {
          console.error('[replyMessage] Notification.persist failed', notifErr && notifErr.stack ? notifErr.stack : notifErr);
        }

        // send push
        const pushRes = await sendPushToUsers(recipients, {
          title,
          body: preview || 'Replied to message',
          data: {
            type: 'message',
            conversation: parentMsg.to ? { scope: 'user', id: String(parentMsg.from === me ? parentMsg.to : parentMsg.from) } : { scope: 'unit', id: String(parentMsg.toUnit._id) },
            messageId: String(msg._id)
          },
          notificationType: 'message'
        });
        if (pushRes && pushRes.ok === false) console.warn('[replyMessage] sendPushToUsers returned error', pushRes);
      }
    } catch (pushErr) {
      console.error('[replyMessage] sendPushToUsers failed', pushErr && pushErr.stack ? pushErr.stack : pushErr);
    }

    return res.json({ ok: true, message: msg });
  } catch (e) {
    console.error('[replyMessage] Unhandled error', e && e.stack ? e.stack : e);
    return res.status(500).json({ ok: false, message: 'Failed to send reply', error: e && e.message ? e.message : String(e) });
  }
}

async function getUnreadCount(req, res) {
  try {
    const me = String(req.user._id);
    const churchId = req.user.church ? String(req.user.church) : null;
    const myRoleUnits = (req.user.roles||[]).filter(r=>['UnitLeader','Member'].includes(r.role) && r.unit).map(r=>String(r.unit));
    const isSuper = (req.user.roles||[]).some(r=>r.role==='SuperAdmin') || req.user.activeRole==='SuperAdmin';
    const isMinAdmin = (req.user.roles||[]).some(r=>r.role==='MinistryAdmin') || req.user.activeRole==='MinistryAdmin';

    let unitIds = myRoleUnits;
    if ((isSuper || isMinAdmin) && churchId) {
      const churchUnits = await Unit.find({ church: churchId }).select('_id');
      unitIds = [...new Set([...unitIds, ...churchUnits.map(u => String(u._id))])];
    }
    
    const count = await Message.countDocuments({
      $or: [
        { to: me },
        { toUnit: { $in: unitIds } }
      ],
      from: { $ne: me },
      readBy: { $nin: [me] },
      deletedFor: { $ne: me }
    });
    
    return res.json({ ok: true, unreadCount: count });
  } catch (e) {
    console.error('getUnreadCount error', e && e.stack ? e.stack : e);
    return res.status(500).json({ ok: false, message: 'Failed to get unread count', error: e && e.message ? e.message : String(e) });
  }
}

module.exports = { sendMessage, listConversations, fetchConversation, markRead, deleteConversation, deleteMessage, addReaction, removeReaction, replyMessage, getUnreadCount };
