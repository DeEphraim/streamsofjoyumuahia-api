const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { listNotifications, markAsRead } = require('../controllers/notificationsController');

router.get('/', authMiddleware, listNotifications);
router.post('/:id/read', authMiddleware, markAsRead);

module.exports = router;
