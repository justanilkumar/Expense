const express = require('express');
const router = express.Router();
const { recordSettlement, listSettlements } = require('../controllers/settlement.controller');
const authMiddleware = require('../middleware/auth.middleware');

router.use(authMiddleware);

router.post('/', recordSettlement);
router.get('/group/:groupId', listSettlements);

module.exports = router;
