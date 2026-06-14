const express = require('express');
const router = express.Router();
const {
  createGroup,
  listGroups,
  getGroupDetails,
  addMember,
  removeMember,
  getBalances,
  getSimplifiedDebts
} = require('../controllers/group.controller');
const authMiddleware = require('../middleware/auth.middleware');

router.use(authMiddleware);

router.post('/', createGroup);
router.get('/', listGroups);
router.get('/:id', getGroupDetails);
router.post('/:id/members', addMember);
router.delete('/:id/members/:userId', removeMember);
router.get('/:id/balances', getBalances);
router.get('/:id/debts', getSimplifiedDebts);

module.exports = router;
