const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { createInvitation, listInvitations, updateInvitation, deleteInvitation } = require('../controllers/invitationsController');

router.post('/', authMiddleware, createInvitation);
router.get('/', authMiddleware, listInvitations);
router.put('/:id', authMiddleware, updateInvitation);
router.delete('/:id', authMiddleware, deleteInvitation);

module.exports = router;