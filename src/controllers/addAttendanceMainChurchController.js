const AddAttendanceMainChurch = require('../models/AddAttendanceMainChurch');

// Create a new attendance record
exports.createAttendance = async (req, res) => {
  try {
    const { date, serviceType, maleCount, femaleCount, total } = req.body;
    const newAttendance = new AddAttendanceMainChurch({
      date,
      serviceType,
      maleCount,
      femaleCount,
      total,
    });
    const savedAttendance = await newAttendance.save();
    res.status(201).json(savedAttendance);
  } catch (error) {
    res.status(500).json({ message: 'Error creating attendance', error });
  }
};

// Get all attendance records
exports.getAllAttendances = async (req, res) => {
  try {
    const attendances = await AddAttendanceMainChurch.find();
    res.status(200).json(attendances);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching attendances', error });
  }
};

// Get a single attendance record by ID
exports.getAttendanceById = async (req, res) => {
  try {
    const attendance = await AddAttendanceMainChurch.findById(req.params.id);
    if (!attendance) {
      return res.status(404).json({ message: 'Attendance not found' });
    }
    res.status(200).json(attendance);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching attendance', error });
  }
};

// Update an attendance record
exports.updateAttendance = async (req, res) => {
  try {
    const { date, serviceType, maleCount, femaleCount, total } = req.body;
    const updatedAttendance = await AddAttendanceMainChurch.findByIdAndUpdate(
      req.params.id,
      { date, serviceType, maleCount, femaleCount, total },
      { new: true }
    );
    if (!updatedAttendance) {
      return res.status(404).json({ message: 'Attendance not found' });
    }
    res.status(200).json(updatedAttendance);
  } catch (error) {
    res.status(500).json({ message: 'Error updating attendance', error });
  }
};

// Delete an attendance record
exports.deleteAttendance = async (req, res) => {
  try {
    const deletedAttendance = await AddAttendanceMainChurch.findByIdAndDelete(req.params.id);
    if (!deletedAttendance) {
      return res.status(404).json({ message: 'Attendance not found' });
    }
    res.status(200).json({ message: 'Attendance deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting attendance', error });
  }
};