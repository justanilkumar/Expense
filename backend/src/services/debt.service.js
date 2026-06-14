const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * Get exchange rate for a given currency and date.
 * Currency defaults to INR (rate = 1).
 * For USD, looks up closest rate on or before the date.
 */
async function getExchangeRate(currency, date) {
  if (!currency || currency.toUpperCase() === 'INR') {
    return 1.0;
  }

  const targetDate = new Date(date);
  
  // Find the closest exchange rate effective on or before the transaction date
  const rateRecord = await prisma.exchangeRate.findFirst({
    where: {
      currency: currency.toUpperCase(),
      effectiveDate: {
        lte: targetDate
      }
    },
    orderBy: {
      effectiveDate: 'desc'
    }
  });

  if (rateRecord) {
    return rateRecord.conversionRate;
  }

  // Fallback to closest rate overall if no prior rate is found
  const fallbackRecord = await prisma.exchangeRate.findFirst({
    where: { currency: currency.toUpperCase() },
    orderBy: { effectiveDate: 'asc' }
  });

  return fallbackRecord ? fallbackRecord.conversionRate : 83.0; // Default rate 1 USD = 83 INR
}

/**
 * Calculates net balances for all members in a group in INR.
 * Returns an object mapping user IDs to their net balance, name, and email.
 */
async function calculateGroupBalances(groupId) {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    include: {
      members: {
        include: {
          user: true
        }
      }
    }
  });

  if (!group) {
    throw new Error('Group not found');
  }

  // Initialize balances to 0 for all active and historical group members
  const balances = {};
  group.members.forEach(member => {
    balances[member.userId] = {
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      netBalance: 0.0 // positive = owed money, negative = owes money
    };
  });

  // 1. Process Expenses
  const expenses = await prisma.expense.findMany({
    where: { groupId },
    include: {
      participants: true
    }
  });

  for (const expense of expenses) {
    const rate = await getExchangeRate(expense.currency, expense.date);
    const amountInINR = expense.amount * rate;

    // The payer gets credited the full amount
    if (balances[expense.paidById]) {
      balances[expense.paidById].netBalance += amountInINR;
    } else {
      // Payer is not currently in group (historical member deleted/inactive)
      balances[expense.paidById] = {
        userId: expense.paidById,
        name: 'Unknown User (Payer)',
        email: '',
        netBalance: amountInINR
      };
    }

    // Each participant gets debited their share
    for (const participant of expense.participants) {
      const partAmountInINR = participant.amount * rate;
      if (balances[participant.userId]) {
        balances[participant.userId].netBalance -= partAmountInINR;
      } else {
        balances[participant.userId] = {
          userId: participant.userId,
          name: 'Unknown User (Participant)',
          email: '',
          netBalance: -partAmountInINR
        };
      }
    }
  }

  // 2. Process Settlements
  const settlements = await prisma.settlement.findMany({
    where: { groupId }
  });

  for (const settlement of settlements) {
    const rate = await getExchangeRate(settlement.currency, settlement.date);
    const amountInINR = settlement.amount * rate;

    // Payer of settlement is credited (they paid off debt)
    if (balances[settlement.payerId]) {
      balances[settlement.payerId].netBalance += amountInINR;
    }

    // Payee of settlement is debited (they received money)
    if (balances[settlement.payeeId]) {
      balances[settlement.payeeId].netBalance -= amountInINR;
    }
  }

  // Round balances to 2 decimal places to handle floating-point drift
  Object.keys(balances).forEach(userId => {
    balances[userId].netBalance = Math.round(balances[userId].netBalance * 100) / 100;
  });

  return balances;
}

/**
 * Simplifies debts between group members.
 * Input: Map of user balances (from calculateGroupBalances).
 * Output: Array of transaction objects { from: userId, to: userId, fromName, toName, amount }
 */
function simplifyDebts(balancesMap) {
  // Convert map to array of members with non-zero balances
  const balances = Object.values(balancesMap)
    .map(b => ({
      userId: b.userId,
      name: b.name,
      netBalance: b.netBalance
    }))
    .filter(b => Math.abs(b.netBalance) > 0.01);

  const debtors = balances
    .filter(b => b.netBalance < 0)
    .sort((a, b) => a.netBalance - b.netBalance); // most negative first

  const creditors = balances
    .filter(b => b.netBalance > 0)
    .sort((a, b) => b.netBalance - a.netBalance); // most positive first

  const transactions = [];

  let debtorIdx = 0;
  let creditorIdx = 0;

  while (debtorIdx < debtors.length && creditorIdx < creditors.length) {
    const debtor = debtors[debtorIdx];
    const creditor = creditors[creditorIdx];

    const amountOwed = Math.abs(debtor.netBalance);
    const amountCredited = creditor.netBalance;

    const settleAmount = Math.round(Math.min(amountOwed, amountCredited) * 100) / 100;

    if (settleAmount > 0.01) {
      transactions.push({
        from: debtor.userId,
        fromName: debtor.name,
        to: creditor.userId,
        toName: creditor.name,
        amount: settleAmount
      });
    }

    // Adjust balances
    debtor.netBalance += settleAmount;
    creditor.netBalance -= settleAmount;

    // Move pointers
    if (Math.abs(debtor.netBalance) <= 0.01) {
      debtorIdx++;
    }
    if (Math.abs(creditor.netBalance) <= 0.01) {
      creditorIdx++;
    }
  }

  return transactions;
}

module.exports = {
  getExchangeRate,
  calculateGroupBalances,
  simplifyDebts
};
