const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { createJoinRequest, approveJoinRequest, rejectJoinRequest } = require('../controllers/joinRequestsController');

router.post('/', authMiddleware, createJoinRequest);
router.post('/:id/approve', authMiddleware, approveJoinRequest);
router.post('/:id/reject', authMiddleware, rejectJoinRequest);

module.exports = router;
