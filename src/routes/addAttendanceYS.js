const express = require('express');
const router = express.Router();
const addAttendanceYSController = require('../controllers/addAttendanceYSController');

// Routes for AddAttendanceYS
router.post('/', addAttendanceYSController.createAttendance);
router.get('/', addAttendanceYSController.getAllAttendances);
router.get('/:id', addAttendanceYSController.getAttendanceById);
router.put('/:id', addAttendanceYSController.updateAttendance);
router.delete('/:id', addAttendanceYSController.deleteAttendance);

module.exports = router;