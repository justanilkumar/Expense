const express = require('express');
const router = express.Router();
const multer = require('multer');
const {
  uploadCsv,
  listJobs,
  getJobDetails,
  resolveIssue,
  finalizeImport
} = require('../controllers/import.controller');
const authMiddleware = require('../middleware/auth.middleware');

// Setup multer for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

router.use(authMiddleware);

router.post('/upload', upload.single('file'), uploadCsv);
router.get('/group/:groupId/jobs', listJobs);
router.get('/jobs/:id', getJobDetails);
router.post('/issues/:issueId/resolve', resolveIssue);
router.post('/jobs/:id/finalize', finalizeImport);

module.exports = router;
