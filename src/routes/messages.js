const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const messagesController = require('../controllers/messagesController');

router.post('/', authMiddleware, messagesController.sendMessage);
router.get('/conversations', authMiddleware, messagesController.listConversations);
router.get('/conversation/:scope/:id', authMiddleware, messagesController.fetchConversation); // scope in ['user','unit']
router.post('/mark-read', authMiddleware, messagesController.markRead);
router.delete('/conversation', authMiddleware, messagesController.deleteConversation);
router.delete('/:id', authMiddleware, messagesController.deleteMessage);
router.post('/:id/reactions', authMiddleware, messagesController.addReaction);
router.delete('/:id/reactions', authMiddleware, messagesController.removeReaction);
router.post('/:id/reply', authMiddleware, messagesController.replyMessage);
router.get('/unread-count', authMiddleware, messagesController.getUnreadCount);

module.exports = router;
