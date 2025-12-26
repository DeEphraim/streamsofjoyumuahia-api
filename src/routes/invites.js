const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { createInvite, listInvites, updateInvite, deleteInvite } = require('../controllers/inviteController');

router.post('/', authMiddleware, createInvite);
router.get('/', authMiddleware, listInvites);
router.put('/:id', authMiddleware, updateInvite);
router.delete('/:id', authMiddleware, deleteInvite);

module.exports = router;
