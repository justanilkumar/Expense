const express = require('express');
const router = express.Router();
const { getRates, createRate } = require('../controllers/rate.controller');
const authMiddleware = require('../middleware/auth.middleware');

router.use(authMiddleware);

router.get('/', getRates);
router.post('/', createRate);

module.exports = router;
