const { parse } = require('csv-parse/sync');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Helper to normalize name for lookup
function normalizeName(name) {
  if (!name) return '';
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

// Parse dates in various formats: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, "Month DD", etc.
function parseCsvDate(dateStr) {
  if (!dateStr) return null;
  const cleanStr = dateStr.trim();

  // Try standard ISO format YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanStr)) {
    const d = new Date(cleanStr);
    if (!isNaN(d.getTime())) return d;
  }

  // Try DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = cleanStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1; // 0-indexed
    const year = parseInt(dmyMatch[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }

  // Try "Mar 14" format (missing year, assume 2026 based on context)
  const monthDayMatch = cleanStr.match(/^([A-Za-z]{3})\s+(\d{1,2})$/);
  if (monthDayMatch) {
    const months = {
      jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
      jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
    };
    const monthStr = monthDayMatch[1].toLowerCase().substring(0, 3);
    const day = parseInt(monthDayMatch[2], 10);
    if (months[monthStr] !== undefined) {
      const d = new Date(2026, months[monthStr], day); // Default year 2026
      if (!isNaN(d.getTime())) return d;
    }
  }

  // Last resort: native Date constructor
  const nativeDate = new Date(cleanStr);
  if (!isNaN(nativeDate.getTime())) return nativeDate;

  return null;
}

/**
 * Checks for anomalies in a single CSV row and returns list of issue objects.
 */
async function analyzeRow(row, rowNum, groupId, groupMembers, dbExpenses, fileExpensesSoFar) {
  const issues = [];
  const rawDate = row.date;
  const rawDescription = row.description || '';
  const rawPaidBy = row.paid_by;
  const rawAmount = row.amount;
  const rawCurrency = row.currency;
  const rawSplitType = row.split_type || 'equal';
  const rawSplitWith = row.split_with || '';
  const rawSplitDetails = row.split_details || '';
  const rawNotes = row.notes || '';

  // 1. Validate Date
  const parsedDate = parseCsvDate(rawDate);
  let finalDate = parsedDate;
  if (!parsedDate) {
    issues.push({
      rowNumber: rowNum,
      issue: `Invalid date format: "${rawDate}"`,
      severity: 'ERROR',
      suggestedAction: 'Input date manually as YYYY-MM-DD or assume current date',
      expenseData: JSON.stringify(row)
    });
    finalDate = new Date(); // fallback for checking other rules
  } else {
    // Check future date relative to system current time (2026-06-14)
    const systemToday = new Date('2026-06-14');
    if (parsedDate > systemToday) {
      issues.push({
        rowNumber: rowNum,
        issue: `Future date: ${rawDate}`,
        severity: 'WARNING',
        suggestedAction: `Verify if this is correct or change to current date`,
        expenseData: JSON.stringify(row)
      });
    }
  }

  // 2. Validate Amount
  let amountStr = String(rawAmount || '').replace(/,/g, '').trim();
  let amountVal = parseFloat(amountStr);
  if (amountStr === '' || isNaN(amountVal) || amountVal === 0) {
    issues.push({
      rowNumber: rowNum,
      issue: 'Blank or zero amount',
      severity: 'ERROR',
      suggestedAction: 'Provide an expense amount greater than 0',
      expenseData: JSON.stringify(row)
    });
  } else {
    if (amountVal < 0) {
      issues.push({
        rowNumber: rowNum,
        issue: `Negative amount: ${amountVal}`,
        severity: 'WARNING',
        suggestedAction: 'Convert this into a Refund/Negative Expense or record as a Settlement',
        expenseData: JSON.stringify(row)
      });
    }
    // Check decimal places
    const decParts = amountStr.split('.');
    if (decParts.length > 1 && decParts[1].length > 2) {
      issues.push({
        rowNumber: rowNum,
        issue: `Amount has ${decParts[1].length} decimal places (expected maximum of 2)`,
        severity: 'WARNING',
        suggestedAction: `Round the amount to ${parseFloat(amountVal.toFixed(2))}`,
        expenseData: JSON.stringify(row)
      });
    }
  }

  // 3. Currency Validation
  let finalCurrency = (rawCurrency || '').trim().toUpperCase();
  if (!finalCurrency) {
    issues.push({
      rowNumber: rowNum,
      issue: 'Blank currency field',
      severity: 'WARNING',
      suggestedAction: 'Set currency to INR',
      expenseData: JSON.stringify(row)
    });
    finalCurrency = 'INR';
  } else if (finalCurrency !== 'INR' && finalCurrency !== 'USD') {
    issues.push({
      rowNumber: rowNum,
      issue: `Unsupported currency: "${finalCurrency}"`,
      severity: 'ERROR',
      suggestedAction: 'Change currency to INR or USD',
      expenseData: JSON.stringify(row)
    });
  }

  // 4. Missing Payer
  let payerUser = null;
  const normalizedPayerName = normalizeName(rawPaidBy);
  if (!rawPaidBy || normalizedPayerName === '') {
    issues.push({
      rowNumber: rowNum,
      issue: 'Missing payer name',
      severity: 'ERROR',
      suggestedAction: 'Select a valid group member who paid',
      expenseData: JSON.stringify(row)
    });
  } else {
    // Find matching group member
    payerUser = groupMembers.find(m => normalizeName(m.user.name) === normalizedPayerName);
    if (!payerUser) {
      // Typo checks or unknown member
      issues.push({
        rowNumber: rowNum,
        issue: `Unknown member (Payer): "${rawPaidBy}"`,
        severity: 'ERROR',
        suggestedAction: `Select an existing group member or add "${rawPaidBy}" to the group`,
        expenseData: JSON.stringify(row)
      });
    }
  }

  // 5. Participants (Split With)
  const participantNames = (rawSplitWith || '').split(';').map(n => n.trim()).filter(Boolean);
  const normalizedPartNames = participantNames.map(n => normalizeName(n));

  if (participantNames.length === 0) {
    issues.push({
      rowNumber: rowNum,
      issue: 'Missing split participants',
      severity: 'ERROR',
      suggestedAction: 'Add at least one participant to split with',
      expenseData: JSON.stringify(row)
    });
  } else {
    // Check if participants exist in the group
    participantNames.forEach(name => {
      const match = groupMembers.find(m => normalizeName(m.user.name) === normalizeName(name));
      if (!match) {
        issues.push({
          rowNumber: rowNum,
          issue: `Unknown member (Participant): "${name}"`,
          severity: 'ERROR',
          suggestedAction: `Select an existing member or add "${name}" to the group`,
          expenseData: JSON.stringify(row)
        });
      }
    });
  }

  // 6. Member active on expense date check
  if (finalDate) {
    // Check payer activity
    if (payerUser) {
      const join = new Date(payerUser.joinedAt);
      const leave = payerUser.leftAt ? new Date(payerUser.leftAt) : null;
      if (finalDate < join || (leave && finalDate > leave)) {
        issues.push({
          rowNumber: rowNum,
          issue: `Payer "${rawPaidBy}" was not active on the expense date (${finalDate.toISOString().split('T')[0]})`,
          severity: 'WARNING',
          suggestedAction: 'Adjust the joined date or remove activity limit',
          expenseData: JSON.stringify(row)
        });
      }
    }

    // Check participants activity
    participantNames.forEach(name => {
      const match = groupMembers.find(m => normalizeName(m.user.name) === normalizeName(name));
      if (match) {
        const join = new Date(match.joinedAt);
        const leave = match.leftAt ? new Date(match.leftAt) : null;
        if (finalDate < join || (leave && finalDate > leave)) {
          issues.push({
            rowNumber: rowNum,
            issue: `Participant "${name}" was not active on the expense date (${finalDate.toISOString().split('T')[0]})`,
            severity: 'WARNING',
            suggestedAction: 'Exclude member from split or update active date ranges',
            expenseData: JSON.stringify(row)
          });
        }
      }
    });
  }

  // 7. Split details validation (Percentage, Unequal/Exact, Share)
  const normSplitType = rawSplitType.trim().toLowerCase();
  if (normSplitType === 'percentage') {
    // Parse percentage details: e.g. "Aisha 30%; Rohan 30%; Priya 30%; Meera 20%"
    // Or "Aisha 30, Rohan 30"
    const pctMatches = [...rawSplitDetails.matchAll(/([A-Za-z\s]+)\s*(\d+(?:\.\d+)?)\s*%/g)];
    let totalPct = 0;
    pctMatches.forEach(m => {
      totalPct += parseFloat(m[2]);
    });

    // Alternate parsing if they didn't write % sign
    if (pctMatches.length === 0 && rawSplitDetails) {
      const parts = rawSplitDetails.split(';').map(p => p.trim()).filter(Boolean);
      parts.forEach(p => {
        const numMatch = p.match(/([A-Za-z\s]+)\s*(\d+(?:\.\d+)?)/);
        if (numMatch) {
          totalPct += parseFloat(numMatch[2]);
        }
      });
    }

    if (totalPct !== 100 && totalPct > 0) {
      issues.push({
        rowNumber: rowNum,
        issue: `Split percentages sum up to ${totalPct}% (expected exactly 100%)`,
        severity: 'WARNING',
        suggestedAction: `Recalculate percentages proportionally to sum to 100%`,
        expenseData: JSON.stringify(row)
      });
    }
  } else if (normSplitType === 'unequal' || normSplitType === 'exact') {
    // Check if unequal split details sum to amount
    const amtMatches = [...rawSplitDetails.matchAll(/([A-Za-z\s]+)\s*(\d+(?:\.\d+)?)/g)];
    let totalSplitAmt = 0;
    amtMatches.forEach(m => {
      totalSplitAmt += parseFloat(m[2]);
    });

    if (amountVal && totalSplitAmt > 0 && Math.abs(totalSplitAmt - amountVal) > 0.05) {
      issues.push({
        rowNumber: rowNum,
        issue: `Split details sum to ${totalSplitAmt} but expense amount is ${amountVal}`,
        severity: 'WARNING',
        suggestedAction: `Adjust split details to equal ${amountVal} or change the amount`,
        expenseData: JSON.stringify(row)
      });
    }
  }

  // 8. Settlement recorded as expense check
  const descLower = rawDescription.toLowerCase();
  const notesLower = rawNotes.toLowerCase();
  const isSettlementKeyword = descLower.includes('paid') || descLower.includes('settl') || descLower.includes('transfer') || descLower.includes('repay') || notesLower.includes('settlement');
  const isSingleParticipant = participantNames.length === 1 && !normalizedPartNames.includes(normalizedPayerName);

  if (isSettlementKeyword || (isSingleParticipant && (descLower.includes('paid') || descLower.includes('sent') || descLower.includes('received')))) {
    issues.push({
      rowNumber: rowNum,
      issue: `Settlement recorded as expense ("${rawDescription}")`,
      severity: 'WARNING',
      suggestedAction: 'Import this transaction as a Settlement instead of an Expense',
      expenseData: JSON.stringify(row)
    });
  }

  // 9. Duplicate Expenses check
  const checkDesc = rawDescription.trim().toLowerCase();
  const isDuplicate = (expense) => {
    if (!expense) return false;
    const sameDate = finalDate && new Date(expense.date).toISOString().split('T')[0] === finalDate.toISOString().split('T')[0];
    const sameAmount = Math.abs(expense.amount - amountVal) < 0.01;
    const samePayer = expense.paidBy === rawPaidBy || expense.paidById === (payerUser ? payerUser.userId : null);
    
    // Fuzzy match description
    const descA = expense.description.trim().toLowerCase();
    const isSimilarDesc = descA === checkDesc || 
                          descA.includes(checkDesc) || 
                          checkDesc.includes(descA) ||
                          (descA.substring(0, 5) === checkDesc.substring(0, 5) && descA.length > 3);
    
    return sameDate && sameAmount && samePayer && isSimilarDesc;
  };

  const dupInDb = dbExpenses.some(e => isDuplicate(e));
  const dupInFile = fileExpensesSoFar.some(e => isDuplicate(e));

  if (dupInDb || dupInFile) {
    issues.push({
      rowNumber: rowNum,
      issue: `Possible duplicate expense: "${rawDescription}" of ${amountVal} ${finalCurrency} on ${rawDate}`,
      severity: 'WARNING',
      suggestedAction: 'Ignore this row during import',
      expenseData: JSON.stringify(row)
    });
  }

  return issues;
}

/**
 * Parses CSV text, runs validation and creates staging ImportJob & ImportIssues in DB.
 */
async function processCsvImport(fileContent, groupId, jobName) {
  // Parse CSV records
  const records = parse(fileContent, {
    columns: true,
    skip_empty_lines: true,
    trim: true
  });

  // Get active/historical group members
  const groupMembers = await prisma.groupMember.findMany({
    where: { groupId },
    include: { user: true }
  });

  // Get existing db expenses for duplicate detection
  const dbExpenses = await prisma.expense.findMany({
    where: { groupId }
  });

  // Create an ImportJob in staging state PENDING
  const job = await prisma.importJob.create({
    data: {
      name: jobName || `Import ${new Date().toLocaleDateString()}`,
      groupId,
      status: 'PENDING'
    }
  });

  const fileExpensesSoFar = [];
  const issuesToSave = [];

  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    const rowNum = i + 2; // header is row 1, first data row is 2

    const rowIssues = await analyzeRow(row, rowNum, groupId, groupMembers, dbExpenses, fileExpensesSoFar);
    
    if (rowIssues.length > 0) {
      // Combine multiple issues on the same row into a single database entry
      const joinedIssue = rowIssues.map(x => x.issue).join('; ');
      const joinedAction = rowIssues.map(x => x.suggestedAction).join('; ');
      const hasError = rowIssues.some(x => x.severity === 'ERROR');
      
      issuesToSave.push({
        jobId: job.id,
        rowNumber: rowNum,
        issue: joinedIssue,
        severity: hasError ? 'ERROR' : 'WARNING',
        suggestedAction: joinedAction,
        expenseData: JSON.stringify(row), // store raw row
        resolved: false
      });
    } else {
      // Row is valid, create a staging entry that is already resolved
      issuesToSave.push({
        jobId: job.id,
        rowNumber: rowNum,
        issue: 'No anomalies detected',
        severity: 'OK',
        suggestedAction: 'None',
        expenseData: JSON.stringify(row),
        resolved: true,
        actionTaken: 'Auto-approved (Valid Row)'
      });
    }

    // Add parsed data to fileExpensesSoFar for duplicate detection inside the file itself
    const amt = parseFloat(String(row.amount || '').replace(/,/g, ''));
    const pDate = parseCsvDate(row.date) || new Date();
    fileExpensesSoFar.push({
      date: pDate,
      amount: isNaN(amt) ? 0 : amt,
      paidBy: row.paid_by,
      description: row.description || ''
    });
  }

  // Create issues in the database
  if (issuesToSave.length > 0) {
    await prisma.importIssue.createMany({
      data: issuesToSave
    });
  }

  // Check if any row has unresolved issues
  const hasUnresolved = issuesToSave.some(issue => !issue.resolved);
  
  await prisma.importJob.update({
    where: { id: job.id },
    data: { status: hasUnresolved ? 'PENDING' : 'COMPLETED' }
  });

  return {
    jobId: job.id,
    issuesCount: issuesToSave.filter(i => !i.resolved).length,
    recordsCount: records.length
  };
}

module.exports = {
  parseCsvDate,
  processCsvImport,
  analyzeRow
};
