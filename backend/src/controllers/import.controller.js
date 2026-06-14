const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const { processCsvImport, parseCsvDate } = require('../services/import.service');

// Helper to normalize name for lookup
function normalizeName(name) {
  if (!name) return '';
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

// Helper to compute splits for finalization
function calculateFinalSplits(totalAmount, splitType, participantsList, splitDetails, groupMembers) {
  const count = participantsList.length;
  let resolvedParts = [];

  // Find user IDs for the participants
  const participantsWithIds = participantsList.map(name => {
    const member = groupMembers.find(m => normalizeName(m.user.name) === normalizeName(name));
    if (!member) {
      throw new Error(`Participant "${name}" not found in group members during finalization.`);
    }
    return {
      userId: member.userId,
      name: name
    };
  });

  const normType = splitType.trim().toLowerCase();

  if (normType === 'equal' || !normType) {
    const equalShare = Math.round((totalAmount / count) * 100) / 100;
    let sum = 0;
    resolvedParts = participantsWithIds.map((p, idx) => {
      let amt = equalShare;
      if (idx === count - 1) {
        amt = Math.round((totalAmount - sum) * 100) / 100;
      } else {
        sum += equalShare;
      }
      return { userId: p.userId, amount: amt, share: null };
    });
  } 
  
  else if (normType === 'percentage') {
    // Parse percentage details: e.g. "Aisha 30%; Rohan 30%; Priya 30%; Meera 20%"
    const pctMap = {};
    const pctMatches = [...splitDetails.matchAll(/([A-Za-z\s]+)\s*(\d+(?:\.\d+)?)\s*%/g)];
    pctMatches.forEach(m => {
      pctMap[normalizeName(m[1])] = parseFloat(m[2]);
    });

    if (pctMatches.length === 0 && splitDetails) {
      const parts = splitDetails.split(';').map(p => p.trim()).filter(Boolean);
      parts.forEach(p => {
        const numMatch = p.match(/([A-Za-z\s]+)\s*(\d+(?:\.\d+)?)/);
        if (numMatch) {
          pctMap[normalizeName(numMatch[1])] = parseFloat(numMatch[2]);
        }
      });
    }

    let sum = 0;
    let totalPct = 0;
    resolvedParts = participantsWithIds.map((p, idx) => {
      const pct = pctMap[normalizeName(p.name)] || (100 / count); // fallback to equal
      totalPct += pct;
      let amt = Math.round((totalAmount * (pct / 100)) * 100) / 100;
      sum += amt;

      if (idx === count - 1 && Math.abs(totalPct - 100) < 0.1) {
        amt = Math.round((totalAmount - (sum - amt)) * 100) / 100;
      }
      return { userId: p.userId, amount: amt, share: pct };
    });
  } 
  
  else if (normType === 'unequal' || normType === 'exact') {
    const amtMap = {};
    const amtMatches = [...splitDetails.matchAll(/([A-Za-z\s]+)\s*(\d+(?:\.\d+)?)/g)];
    amtMatches.forEach(m => {
      amtMap[normalizeName(m[1])] = parseFloat(m[2]);
    });

    resolvedParts = participantsWithIds.map(p => {
      const amt = amtMap[normalizeName(p.name)] || 0;
      return { userId: p.userId, amount: amt, share: amt };
    });
  } 
  
  else if (normType === 'share') {
    const shareMap = {};
    const shareMatches = [...splitDetails.matchAll(/([A-Za-z\s]+)\s*(\d+(?:\.\d+)?)/g)];
    shareMatches.forEach(m => {
      shareMap[normalizeName(m[1])] = parseFloat(m[2]);
    });

    let totalShares = 0;
    participantsWithIds.forEach(p => {
      const sh = shareMap[normalizeName(p.name)] || 1; // default to 1 share
      totalShares += sh;
    });

    let sum = 0;
    resolvedParts = participantsWithIds.map((p, idx) => {
      const sh = shareMap[normalizeName(p.name)] || 1;
      let amt = Math.round((totalAmount * (sh / totalShares)) * 100) / 100;
      if (idx === count - 1) {
        amt = Math.round((totalAmount - sum) * 100) / 100;
      } else {
        sum += amt;
      }
      return { userId: p.userId, amount: amt, share: sh };
    });
  }

  return resolvedParts;
}

const uploadCsv = async (req, res) => {
  const groupId = parseInt(req.query.groupId || req.body.groupId);
  if (!groupId) {
    return res.status(400).json({ error: 'groupId is required.' });
  }

  if (!req.file) {
    return res.status(400).json({ error: 'No CSV file uploaded.' });
  }

  try {
    const fileContent = req.file.buffer.toString('utf-8');
    const result = await processCsvImport(fileContent, groupId, req.file.originalname);
    return res.status(201).json(result);
  } catch (error) {
    console.error('Upload CSV error:', error);
    return res.status(500).json({ error: `Importer crash protection: ${error.message}` });
  }
};

const listJobs = async (req, res) => {
  const groupId = parseInt(req.params.groupId);

  try {
    const jobs = await prisma.importJob.findMany({
      where: { groupId },
      include: {
        _count: {
          select: {
            issues: { where: { resolved: false } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return res.json(jobs);
  } catch (error) {
    console.error('List jobs error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const getJobDetails = async (req, res) => {
  const jobId = parseInt(req.params.id);

  try {
    const job = await prisma.importJob.findUnique({
      where: { id: jobId },
      include: {
        issues: {
          orderBy: { rowNumber: 'asc' }
        }
      }
    });

    if (!job) {
      return res.status(404).json({ error: 'Import job not found.' });
    }

    return res.json(job);
  } catch (error) {
    console.error('Get job details error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const resolveIssue = async (req, res) => {
  const issueId = parseInt(req.params.issueId);
  const { action, params } = req.body; // action: IGNORE, MAP_MEMBER, CREATE_MEMBER, UPDATE_FIELD, CONVERT_SETTLEMENT

  if (!action) {
    return res.status(400).json({ error: 'Action is required.' });
  }

  try {
    const issue = await prisma.importIssue.findUnique({
      where: { id: issueId },
      include: { job: true }
    });

    if (!issue) {
      return res.status(404).json({ error: 'Import issue not found.' });
    }

    const currentExpenseData = { ...issue.expenseData };
    let actionDetail = '';

    switch (action.toUpperCase()) {
      case 'IGNORE': {
        currentExpenseData.skip = true;
        actionDetail = 'Row ignored and skipped during import.';
        break;
      }

      case 'MAP_MEMBER': {
        const { originalName, targetName } = params;
        if (!originalName || !targetName) {
          return res.status(400).json({ error: 'originalName and targetName parameters are required for mapping.' });
        }

        // Replace name in paid_by or split_with list
        if (normalizeName(currentExpenseData.paid_by) === normalizeName(originalName)) {
          currentExpenseData.paid_by = targetName;
        }

        if (currentExpenseData.split_with) {
          const names = currentExpenseData.split_with.split(';').map(n => n.trim());
          const mappedNames = names.map(n => normalizeName(n) === normalizeName(originalName) ? targetName : n);
          currentExpenseData.split_with = mappedNames.join(';');
        }

        actionDetail = `Mapped member "${originalName}" to "${targetName}".`;
        break;
      }

      case 'CREATE_MEMBER': {
        const { email, name } = params;
        if (!email || !name) {
          return res.status(400).json({ error: 'email and name parameters are required to create a member.' });
        }

        // Add member to group
        let user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
          const defaultPass = await require('bcryptjs').hash('temp12345', 10);
          user = await prisma.user.create({
            data: { email, name, password: defaultPass }
          });
        }

        const existingMember = await prisma.groupMember.findFirst({
          where: { userId: user.id, groupId: issue.job.groupId }
        });

        if (!existingMember) {
          await prisma.groupMember.create({
            data: { userId: user.id, groupId: issue.job.groupId, joinedAt: new Date(), isActive: true }
          });
        } else if (!existingMember.isActive) {
          await prisma.groupMember.update({
            where: { id: existingMember.id },
            data: { isActive: true, joinedAt: new Date(), leftAt: null }
          });
        }

        actionDetail = `Created group member "${name}" (${email}).`;
        break;
      }

      case 'UPDATE_FIELD': {
        const { field, value } = params;
        if (!field || value === undefined) {
          return res.status(400).json({ error: 'field and value are required.' });
        }

        currentExpenseData[field] = value;
        actionDetail = `Updated field "${field}" to "${value}".`;
        break;
      }

      case 'CONVERT_SETTLEMENT': {
        currentExpenseData.is_settlement = true;
        actionDetail = 'Converted transaction to Settlement.';
        break;
      }

      default:
        return res.status(400).json({ error: `Unsupported action: ${action}` });
    }

    // Save changes back to DB
    const updatedIssue = await prisma.importIssue.update({
      where: { id: issueId },
      data: {
        resolved: true,
        actionTaken: actionDetail,
        expenseData: currentExpenseData
      }
    });

    // Recheck job if all resolved
    const unresolvedCount = await prisma.importIssue.count({
      where: { jobId: issue.jobId, resolved: false }
    });

    if (unresolvedCount === 0) {
      await prisma.importJob.update({
        where: { id: issue.jobId },
        data: { status: 'COMPLETED' } // all clear!
      });
    }

    return res.json(updatedIssue);
  } catch (error) {
    console.error('Resolve issue error:', error);
    return res.status(500).json({ error: 'Internal server error while resolving issue.' });
  }
};

const finalizeImport = async (req, res) => {
  const jobId = parseInt(req.params.id);

  try {
    const job = await prisma.importJob.findUnique({
      where: { id: jobId },
      include: {
        issues: true
      }
    });

    if (!job) {
      return res.status(404).json({ error: 'Import job not found.' });
    }

    if (job.status === 'COMPLETED' && job.issues.some(i => !i.resolved)) {
      return res.status(400).json({ error: 'Cannot finalize: there are unresolved anomalies.' });
    }

    const groupMembers = await prisma.groupMember.findMany({
      where: { groupId: job.groupId },
      include: { user: true }
    });

    const importResults = {
      expensesCreated: 0,
      settlementsCreated: 0,
      skippedRows: 0,
      report: []
    };

    // Begin database finalization transaction
    await prisma.$transaction(async (tx) => {
      for (const issue of job.issues) {
        const data = issue.expenseData;

        // Skip rows designated to be ignored
        if (data.skip) {
          importResults.skippedRows++;
          importResults.report.push({
            rowNumber: issue.rowNumber,
            issueDetected: issue.issue,
            severity: issue.severity,
            actionTaken: issue.actionTaken || 'Row Ignored'
          });
          continue;
        }

        const rawAmount = String(data.amount || '').replace(/,/g, '').trim();
        const amount = parseFloat(rawAmount);
        const description = data.description || '';
        const currency = (data.currency || 'INR').trim().toUpperCase();
        const splitType = (data.split_type || 'equal').trim().toUpperCase();
        const rawDateStr = data.date;

        const date = parseCsvDate(rawDateStr) || new Date();

        // 1. Resolve Payer User ID
        const payerMember = groupMembers.find(m => normalizeName(m.user.name) === normalizeName(data.paid_by));
        if (!payerMember) {
          throw new Error(`Row ${issue.rowNumber}: Payer "${data.paid_by}" could not be mapped to any group member during import.`);
        }
        const paidById = payerMember.userId;

        // 2. Process as Settlement
        if (data.is_settlement) {
          const participantNames = (data.split_with || '').split(';').map(n => n.trim()).filter(Boolean);
          if (participantNames.length !== 1) {
            throw new Error(`Row ${issue.rowNumber}: Settlement must have exactly one recipient in split_with.`);
          }

          const recipientMember = groupMembers.find(m => normalizeName(m.user.name) === normalizeName(participantNames[0]));
          if (!recipientMember) {
            throw new Error(`Row ${issue.rowNumber}: Settlement recipient "${participantNames[0]}" not found.`);
          }

          await tx.settlement.create({
            data: {
              groupId: job.groupId,
              payerId: paidById,
              payeeId: recipientMember.userId,
              amount,
              currency,
              date
            }
          });

          importResults.settlementsCreated++;
          importResults.report.push({
            rowNumber: issue.rowNumber,
            issueDetected: issue.issue,
            severity: issue.severity,
            actionTaken: issue.actionTaken || 'Recorded as Settlement'
          });
        } 
        
        // 3. Process as Expense
        else {
          const participantNames = (data.split_with || '').split(';').map(n => n.trim()).filter(Boolean);
          const splits = calculateFinalSplits(amount, splitType, participantNames, data.split_details || '', groupMembers);

          await tx.expense.create({
            data: {
              title: description,
              amount,
              currency,
              paidById,
              date,
              groupId: job.groupId,
              splitType,
              participants: {
                create: splits.map(s => ({
                  userId: s.userId,
                  amount: s.amount,
                  share: s.share
                }))
              }
            }
          });

          importResults.expensesCreated++;
          importResults.report.push({
            rowNumber: issue.rowNumber,
            issueDetected: issue.issue,
            severity: issue.severity,
            actionTaken: issue.actionTaken || 'Imported as Expense'
          });
        }
      }

      // Mark the job itself as completed (finalized) in the database
      await tx.importJob.update({
        where: { id: jobId },
        data: { status: 'COMPLETED' }
      });
    });

    return res.json(importResults);
  } catch (error) {
    console.error('Finalize import error:', error);
    return res.status(400).json({ error: error.message || 'Error finalizing import.' });
  }
};

module.exports = {
  uploadCsv,
  listJobs,
  getJobDetails,
  resolveIssue,
  finalizeImport
};
