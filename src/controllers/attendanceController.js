const Attendance = require('../models/Attendance');
const Unit = require('../models/Unit');

async function submitAttendance(req, res) {
  const { attendanceList } = req.body;
  if (!attendanceList || !Array.isArray(attendanceList)) {
    return res.status(400).json({ message: 'attendanceList is required and must be an array' });
  }

  // Get unit from user roles
  const leaderRole = req.user.roles.find(r => r.role === 'UnitLeader');
  if (!leaderRole || !leaderRole.unit) {
    return res.status(403).json({ message: 'Only UnitLeaders can submit attendance' });
  }
  const unitId = leaderRole.unit;

  const unit = await Unit.findById(unitId);
  if (!unit) return res.status(404).json({ message: 'Unit not found' });

  // Only unit leaders of unit or superadmin can submit
  const isSuper = req.user.roles.some(r => r.role === 'SuperAdmin');
  if (!isSuper && !leaderRole) return res.status(403).json({ message: 'Only SuperAdmin or UnitLeader of this unit can submit attendance' });

  const attendances = [];
  for (const item of attendanceList) {
    const { date, serviceType, male, female, total } = item;
    const att = await Attendance.create({
      unit: unitId,
      date: new Date(date),
      serviceType,
      maleCount: male,
      femaleCount: female,
      total,
      submittedBy: req.user._id
    });
    attendances.push(att);
  }

  res.json({ ok: true, attendances });
}

async function getAttendances(req, res) {
  const isSuper = req.user.roles.some(r => r.role === 'SuperAdmin');
  const leaderOfUnit = req.user.roles.find(r => r.role === 'UnitLeader');
  
  let query = {};
  if (isSuper) {
    // No filter, get all
  } else if (leaderOfUnit) {
    query.unit = leaderOfUnit.unit;
  } else {
    // No permission to view any attendance
    return res.json([]);
  }

  const attendances = await Attendance.find(query).populate('unit', 'name').sort({ date: -1 });
  res.json(attendances);
}

async function updateAttendance(req, res) {
  const { id } = req.params;
  const { date, maleCount, femaleCount, serviceType } = req.body;

  const attendance = await Attendance.findById(id);
  if (!attendance) return res.status(404).json({ error: 'Attendance record not found' });

  const isSuper = req.user.roles.some(r => r.role === 'SuperAdmin');
  const isLeader = req.user.roles.some(r => r.role === 'UnitLeader' && r.unit && r.unit.toString() === attendance.unit.toString());

  if (!isSuper && !isLeader) {
    return res.status(403).json({ error: 'You are not authorized to update this attendance record' });
  }

  attendance.date = date ? new Date(date) : attendance.date;
  attendance.maleCount = maleCount;
  attendance.femaleCount = femaleCount;
  attendance.serviceType = serviceType;
  attendance.total = (parseInt(maleCount || 0) + parseInt(femaleCount || 0));

  await attendance.save();

  res.json({ ok: true, attendance });
}

async function deleteAttendance(req, res) {
  const { id } = req.params;

  const attendance = await Attendance.findById(id);
  if (!attendance) return res.status(404).json({ error: 'Attendance record not found' });

  const isSuper = req.user.roles.some(r => r.role === 'SuperAdmin');
  const isLeader = req.user.roles.some(r => r.role === 'UnitLeader' && r.unit && r.unit.toString() === attendance.unit.toString());

  if (!isSuper && !isLeader) {
    return res.status(403).json({ error: 'You are not authorized to delete this attendance record' });
  }

  await Attendance.findByIdAndDelete(id);

  res.json({ ok: true, message: 'Attendance record deleted' });
}

module.exports = { 
  submitAttendance,
  getAttendances,
  updateAttendance,
  deleteAttendance
};
