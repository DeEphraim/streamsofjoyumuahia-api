const axios = require('axios');
const DeviceToken = require('../models/DeviceToken');

async function registerDeviceToken(userId, token, platform){
  if(!token) return null;

  try {
    // First, check if this token already exists
    const existingToken = await DeviceToken.findOne({ token });

    if(existingToken){
      // Update user if not set or different
      if(userId && (!existingToken.user || existingToken.user.toString() !== userId.toString())) {
        existingToken.user = userId;
        existingToken.platform = platform || existingToken.platform;
        existingToken.createdAt = new Date(); // Update timestamp for last registration
        await existingToken.save();
        console.log(`registerDeviceToken: Updated existing token for user ${userId}`);
      }
      return existingToken;
    }

    // Create new token
    const newToken = await DeviceToken.create({
      user: userId || undefined,
      token,
      platform: platform || 'expo'
    });

    console.log(`registerDeviceToken: Created new token for user ${userId || 'anonymous'}`);
    return newToken;
  } catch (error) {
    console.error('registerDeviceToken: Error registering token:', error);
    throw error;
  }
}

async function broadcastPush({ title, body, data, icon, target, priority = 'high', notificationType = 'general', scheduledFor }){
  let query = {};
  if (target && target !== 'all') {
    const User = require('../models/User');
    if (target === 'superadmins') {
      // Find super admin users
      const userIds = await User.find({ roles: { $elemMatch: { role: 'SuperAdmin' } }, deleted: { $ne: true } }, { _id: 1 });
      console.log(`BroadcastPush: Found ${userIds.length} superadmin users`);
      query = { user: { $in: userIds.map(u => u._id) } };
    } else if (target === 'active') {
      // Find users active in last 7 days
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const userIds = await User.find({
        lastLogin: { $gte: sevenDaysAgo },
        deleted: { $ne: true }
      }, { _id: 1 });
      console.log(`BroadcastPush: Found ${userIds.length} active users`);
      query = { user: { $in: userIds.map(u => u._id) } };
    } else {
      const roleMap = {
        'members': 'Member',
        'leaders': 'UnitLeader',
        'ministry': 'MinistryAdmin'
      };
      const role = roleMap[target];
      if (role) {
        // Find users with the specific role
        const userIds = await User.find({ activeRole: role, deleted: { $ne: true } }, { _id: 1 });
        console.log(`BroadcastPush: Found ${userIds.length} users with role ${role}`);
        query = { user: { $in: userIds.map(u => u._id) } };
      }
    }
  }

  // Handle scheduling
  if (scheduledFor) {
    const scheduledTime = new Date(scheduledFor);
    const now = new Date();
    if (scheduledTime > now) {
      const delay = scheduledTime.getTime() - now.getTime();
      console.log(`BroadcastPush: Scheduling notification for ${scheduledTime.toISOString()}, delay: ${delay}ms`);
      setTimeout(async () => {
        const result = await broadcastPush({ title, body, data, icon, target, priority, notificationType });
        console.log('Scheduled notification sent:', result);
      }, delay);
      return { ok: true, message: 'Notification scheduled', scheduledFor };
    }
  }

  const tokens = await DeviceToken.find(query, { token: 1, _id: 0 });
  console.log(`BroadcastPush: Found ${tokens.length} device tokens for target ${target || 'all'}`);
  if(!tokens.length) return { ok: true, sent: 0 };

  const messages = tokens.map(t => ({
    to: t.token,
    sound: 'default',
    title,
    body,
    data: { ...data, type: notificationType, timestamp: new Date().toISOString() },
    priority: priority || 'high', // Ensure high priority for instant delivery
    ttl: 86400, // 24 hours TTL
    channelId: notificationType || 'default', // Android notification channel based on type
    color: '#349DC5', // App primary color
    // Add vibration pattern for better user experience
    vibrate: [0, 250, 250, 250],
    // Add badge count
    badge: 1,
    // Add category for iOS
    categoryId: notificationType || 'default',
  }));

  try {
    // Send in chunks of 100 to avoid Expo limits
    const chunkSize = 100;
    const results = [];
    for (let i = 0; i < messages.length; i += chunkSize) {
      const chunk = messages.slice(i, i + chunkSize);
      console.log(`BroadcastPush: Sending chunk ${Math.floor(i/chunkSize) + 1}/${Math.ceil(messages.length/chunkSize)} (${chunk.length} tokens)`);
      const res = await axios.post('https://exp.host/--/api/v2/push/send', chunk, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 30000 // 30 second timeout
      });
      results.push(res.data);
      console.log(`BroadcastPush: Chunk sent successfully, response:`, res.data);
    }

    // Combine results
    const combinedResult = {
      data: results.flatMap(r => r.data || []),
      errors: results.flatMap(r => r.errors || [])
    };

    console.log(`BroadcastPush: Completed sending to ${messages.length} devices`);
    return { ok: true, result: combinedResult, sent: messages.length };
  } catch (e) {
    console.error(`BroadcastPush: Error sending push:`, e?.response?.data || e?.message);
    return { ok: false, error: e?.response?.data || e?.message };
  }
}

// Send a push to a set of specific users (by _id)
async function sendPushToUsers(userIds, { title, body, data, notificationType = 'message' }){
  if (!Array.isArray(userIds) || userIds.length === 0) return { ok:true, sent:0 };
  const tokens = await DeviceToken.find({ user: { $in: userIds } }, { token:1, _id:0 });
  console.log(`sendPushToUsers: Found ${tokens.length} tokens for ${userIds.length} users`);
  if(!tokens.length) return { ok:true, sent:0 };

  const messages = tokens.map(t => ({
    to: t.token,
    sound: 'default',
    title,
    body,
    data: { ...data, type: notificationType, timestamp: new Date().toISOString() },
    priority: 'high', // Ensure high priority for instant delivery
    ttl: 86400, // 24 hours TTL
    channelId: notificationType || 'default', // Android notification channel
    color: '#349DC5', // App primary color
    // Add vibration pattern for better user experience
    vibrate: [0, 250, 250, 250],
    // Add badge count
    badge: 1,
    // Add category for iOS
    categoryId: notificationType || 'default',
  }));

  try {
    // Send in chunks of 100 to avoid Expo limits
    const chunkSize = 100;
    const results = [];
    for (let i = 0; i < messages.length; i += chunkSize) {
      const chunk = messages.slice(i, i + chunkSize);
      console.log(`sendPushToUsers: Sending chunk ${Math.floor(i/chunkSize) + 1}/${Math.ceil(messages.length/chunkSize)} (${chunk.length} tokens)`);
      const res = await axios.post('https://exp.host/--/api/v2/push/send', chunk, {
        headers: { 'Content-Type':'application/json' },
        timeout: 30000 // 30 second timeout
      });
      results.push(res.data);
      console.log(`sendPushToUsers: Chunk sent successfully`);
    }

    // Combine results
    const combinedResult = {
      data: results.flatMap(r => r.data || []),
      errors: results.flatMap(r => r.errors || [])
    };

    console.log(`sendPushToUsers: Completed sending to ${messages.length} devices`);
    return { ok:true, result: combinedResult, sent: messages.length };
  } catch (e){
    console.error(`sendPushToUsers: Error sending push:`, e?.response?.data || e?.message);
    return { ok:false, error: e?.response?.data || e?.message };
  }
}

module.exports = { registerDeviceToken, broadcastPush, sendPushToUsers };
