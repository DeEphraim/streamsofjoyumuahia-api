const Song = require('../models/Song');

function resolveActiveUnit(user){
  if(!user) return null;
  const active = user.activeRole;
  if(!active) return null;
  const roleObj = (user.roles||[]).find(r=>r.role===active && r.unit);
  return roleObj ? roleObj.unit : null;
}

async function listSongs(req, res){
  try {
    const user = req.user;
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
    const activeUnit = resolveActiveUnit(user);
    let unitId = activeUnit;
    if(isSuper && req.query.unitId) unitId = req.query.unitId;
    const q = unitId ? { unit: unitId } : {};
    const songs = await Song.find(q).sort({ releaseDate: -1, createdAt: -1 }).limit(500);
    return res.json({ ok:true, songs });
  } catch(e){
    console.error('listSongs error', e);
    return res.status(500).json({ ok:false, message:'Failed to list songs' });
  }
}

async function createSong(req,res){
  try {
    const user = req.user;
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
    let unitId = resolveActiveUnit(user);
    if(isSuper && req.body.unitId) unitId = req.body.unitId;
    if(!unitId) return res.status(400).json({ ok:false, message:'Active unit required' });
  const { title, composer, vocalLeads, link, releaseDate, description } = req.body||{};
    if(!title) return res.status(400).json({ ok:false, message:'title required' });
  const doc = await Song.create({ title, composer, vocalLeads, link, description, releaseDate: releaseDate? new Date(releaseDate): undefined, unit: unitId, addedBy: user._id });
    return res.json({ ok:true, song: doc });
  } catch(e){
    console.error('createSong error', e);
    return res.status(500).json({ ok:false, message:'Failed to create song' });
  }
}

async function updateSong(req,res){
  try {
    const user = req.user;
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
    const { id } = req.params;
  const updates = { ...req.body };
    if(updates.releaseDate) updates.releaseDate = new Date(updates.releaseDate);
    if(isSuper && updates.unitId) updates.unit = updates.unitId;
    const filter = isSuper ? { _id: id } : { _id: id, unit: resolveActiveUnit(user) };
    const doc = await Song.findOneAndUpdate(filter, { $set: updates }, { new: true });
    return res.json({ ok:true, song: doc });
  } catch(e){
    console.error('updateSong error', e);
    return res.status(500).json({ ok:false, message:'Failed to update song' });
  }
}

async function deleteSong(req,res){
  try {
    const user = req.user;
    const isSuper = (user.roles||[]).some(r=>r.role==='SuperAdmin') || user.activeRole==='SuperAdmin';
    const { id } = req.params;
    const filter = isSuper ? { _id: id } : { _id: id, unit: resolveActiveUnit(user) };
    await Song.deleteOne(filter);
    return res.json({ ok:true });
  } catch(e){
    console.error('deleteSong error', e);
    return res.status(500).json({ ok:false, message:'Failed to delete song' });
  }
}

module.exports = { listSongs, createSong, updateSong, deleteSong };
