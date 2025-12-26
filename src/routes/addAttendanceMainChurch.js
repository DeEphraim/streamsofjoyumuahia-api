const express = require('express');
const router = express.Router();
const {
  createAttendance,
  getAllAttendances,
  getAttendanceById,
  updateAttendance,
  deleteAttendance,
} = require('../controllers/addAttendanceMainChurchController');

// Routes
router.post('/', createAttendance); // Create a new attendance
router.get('/', getAllAttendances); // Get all attendances
router.get('/:id', getAttendanceById); // Get attendance by ID
router.put('/:id', updateAttendance); // Update attendance by ID
router.delete('/:id', deleteAttendance); // Delete attendance by ID

module.exports = router;