const express = require('express');
const router = express.Router();
const { createExpense, editExpense, deleteExpense } = require('../controllers/expense.controller');
const authMiddleware = require('../middleware/auth.middleware');

router.use(authMiddleware);

router.post('/', createExpense);
router.put('/:id', editExpense);
router.delete('/:id', deleteExpense);

module.exports = router;
