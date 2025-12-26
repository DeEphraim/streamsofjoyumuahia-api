const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const {
  getIncomes,
  createIncome,
  updateIncome,
  deleteIncome,
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  getFinancialTotals
} = require('../controllers/adminFinanceController');

// Income routes
router.get('/income', authMiddleware, getIncomes);
router.post('/income', authMiddleware, createIncome);
router.put('/income/:id', authMiddleware, updateIncome);
router.delete('/income/:id', authMiddleware, deleteIncome);

// Expense routes
router.get('/expense', authMiddleware, getExpenses);
router.post('/expense', authMiddleware, createExpense);
router.put('/expense/:id', authMiddleware, updateExpense);
router.delete('/expense/:id', authMiddleware, deleteExpense);

// Financial totals route
router.get('/totals', authMiddleware, getFinancialTotals);

module.exports = router;