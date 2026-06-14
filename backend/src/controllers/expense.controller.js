const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Helper to calculate and validate splits
function calculateSplits(totalAmount, splitType, participants) {
  if (!participants || participants.length === 0) {
    throw new Error('At least one split participant is required.');
  }

  const count = participants.length;
  let calculatedParticipants = [];
  let totalSum = 0;

  switch (splitType.toUpperCase()) {
    case 'EQUAL': {
      const equalShare = Math.round((totalAmount / count) * 100) / 100;
      let sum = 0;

      calculatedParticipants = participants.map((p, idx) => {
        // Handle rounding difference on the last participant
        let amt = equalShare;
        if (idx === count - 1) {
          amt = Math.round((totalAmount - sum) * 100) / 100;
        } else {
          sum += equalShare;
        }
        return {
          userId: p.userId,
          amount: amt,
          share: null
        };
      });
      break;
    }

    case 'EXACT':
    case 'UNEQUAL': {
      calculatedParticipants = participants.map(p => {
        const amt = parseFloat(p.amount);
        if (isNaN(amt) || amt < 0) {
          throw new Error('Invalid split amount specified for a participant.');
        }
        totalSum += amt;
        return {
          userId: p.userId,
          amount: amt,
          share: amt
        };
      });

      // Sum must match total expense amount within rounding tolerance (0.05)
      if (Math.abs(totalSum - totalAmount) > 0.05) {
        throw new Error(`Sum of exact split amounts (${totalSum}) must equal the total expense amount (${totalAmount}).`);
      }
      break;
    }

    case 'PERCENTAGE': {
      let totalPct = 0;
      calculatedParticipants = participants.map((p, idx) => {
        const pct = parseFloat(p.share);
        if (isNaN(pct) || pct < 0) {
          throw new Error('Invalid split percentage specified for a participant.');
        }
        totalPct += pct;

        let amt = Math.round((totalAmount * (pct / 100)) * 100) / 100;
        totalSum += amt;

        // Rounding adjustment for last participant
        if (idx === count - 1 && Math.abs(totalPct - 100) < 0.01) {
          amt = Math.round((totalAmount - (totalSum - amt)) * 100) / 100;
        }

        return {
          userId: p.userId,
          amount: amt,
          share: pct
        };
      });

      if (Math.abs(totalPct - 100) > 0.01) {
        throw new Error(`Sum of split percentages (${totalPct}%) must equal 100%.`);
      }
      break;
    }

    case 'SHARE': {
      let totalShares = 0;
      participants.forEach(p => {
        const sh = parseFloat(p.share);
        if (isNaN(sh) || sh < 0) {
          throw new Error('Invalid split share count specified.');
        }
        totalShares += sh;
      });

      if (totalShares <= 0) {
        throw new Error('Sum of split shares must be greater than 0.');
      }

      let sum = 0;
      calculatedParticipants = participants.map((p, idx) => {
        const sh = parseFloat(p.share);
        let amt = Math.round((totalAmount * (sh / totalShares)) * 100) / 100;
        
        if (idx === count - 1) {
          amt = Math.round((totalAmount - sum) * 100) / 100;
        } else {
          sum += amt;
        }

        return {
          userId: p.userId,
          amount: amt,
          share: sh
        };
      });
      break;
    }

    default:
      throw new Error(`Unsupported split type: ${splitType}`);
  }

  return calculatedParticipants;
}

const createExpense = async (req, res) => {
  const { title, amount, currency, paidById, date, groupId, splitType, participants } = req.body;

  if (!title || !amount || !paidById || !date || !groupId || !splitType) {
    return res.status(400).json({ error: 'Please provide title, amount, paidById, date, groupId, and splitType.' });
  }

  try {
    const totalAmount = parseFloat(amount);
    const parsedPaidById = parseInt(paidById);
    const parsedGroupId = parseInt(groupId);

    // Parse and calculate participant shares
    const finalParticipants = calculateSplits(totalAmount, splitType, participants);

    // Create Expense in database transaction
    const expense = await prisma.$transaction(async (tx) => {
      const exp = await tx.expense.create({
        data: {
          title,
          amount: totalAmount,
          currency: currency || 'INR',
          paidById: parsedPaidById,
          date: new Date(date),
          groupId: parsedGroupId,
          splitType: splitType.toUpperCase(),
          participants: {
            create: finalParticipants.map(p => ({
              userId: p.userId,
              amount: p.amount,
              share: p.share
            }))
          }
        },
        include: {
          participants: true
        }
      });
      return exp;
    });

    return res.status(201).json(expense);
  } catch (error) {
    console.error('Create expense error:', error);
    return res.status(400).json({ error: error.message || 'Error creating expense.' });
  }
};

const editExpense = async (req, res) => {
  const expenseId = parseInt(req.params.id);
  const { title, amount, currency, paidById, date, splitType, participants } = req.body;

  try {
    const existingExpense = await prisma.expense.findUnique({
      where: { id: expenseId }
    });

    if (!existingExpense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }

    const totalAmount = amount !== undefined ? parseFloat(amount) : existingExpense.amount;
    const finalSplitType = splitType || existingExpense.splitType;
    const finalPaidById = paidById !== undefined ? parseInt(paidById) : existingExpense.paidById;

    let finalParticipants = [];
    if (participants && participants.length > 0) {
      finalParticipants = calculateSplits(totalAmount, finalSplitType, participants);
    }

    const updated = await prisma.$transaction(async (tx) => {
      // 1. Update core fields
      const exp = await tx.expense.update({
        where: { id: expenseId },
        data: {
          title: title || existingExpense.title,
          amount: totalAmount,
          currency: currency || existingExpense.currency,
          paidById: finalPaidById,
          date: date ? new Date(date) : existingExpense.date,
          splitType: finalSplitType.toUpperCase()
        }
      });

      // 2. If participants were provided, overwrite splits
      if (participants && participants.length > 0) {
        await tx.expenseParticipant.deleteMany({
          where: { expenseId }
        });

        await tx.expenseParticipant.createMany({
          data: finalParticipants.map(p => ({
            expenseId,
            userId: p.userId,
            amount: p.amount,
            share: p.share
          }))
        });
      }

      return await tx.expense.findUnique({
        where: { id: expenseId },
        include: { participants: true }
      });
    });

    return res.json(updated);
  } catch (error) {
    console.error('Edit expense error:', error);
    return res.status(400).json({ error: error.message || 'Error updating expense.' });
  }
};

const deleteExpense = async (req, res) => {
  const expenseId = parseInt(req.params.id);

  try {
    const existing = await prisma.expense.findUnique({ where: { id: expenseId } });
    if (!existing) {
      return res.status(404).json({ error: 'Expense not found.' });
    }

    await prisma.expense.delete({
      where: { id: expenseId }
    });

    return res.json({ message: 'Expense deleted successfully.' });
  } catch (error) {
    console.error('Delete expense error:', error);
    return res.status(500).json({ error: 'Error deleting expense.' });
  }
};

module.exports = {
  createExpense,
  editExpense,
  deleteExpense
};
