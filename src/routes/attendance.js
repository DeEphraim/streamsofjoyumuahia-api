const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { submitAttendance, getAttendances, updateAttendance, deleteAttendance } = require('../controllers/attendanceController');

router.post('/', authMiddleware, submitAttendance);
router.get('/', authMiddleware, getAttendances);
router.put('/:id', authMiddleware, updateAttendance);
router.delete('/:id', authMiddleware, deleteAttendance);

module.exports = router;
