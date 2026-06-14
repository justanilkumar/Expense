const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const recordSettlement = async (req, res) => {
  const { groupId, payerId, payeeId, amount, currency, date } = req.body;

  if (!groupId || !payerId || !payeeId || !amount) {
    return res.status(400).json({ error: 'Please provide groupId, payerId, payeeId, and amount.' });
  }

  try {
    const settlement = await prisma.settlement.create({
      data: {
        groupId: parseInt(groupId),
        payerId: parseInt(payerId),
        payeeId: parseInt(payeeId),
        amount: parseFloat(amount),
        currency: currency || 'INR',
        date: date ? new Date(date) : new Date()
      },
      include: {
        payer: { select: { id: true, name: true, email: true } },
        payee: { select: { id: true, name: true, email: true } }
      }
    });

    return res.status(201).json(settlement);
  } catch (error) {
    console.error('Record settlement error:', error);
    return res.status(500).json({ error: 'Internal server error while recording settlement.' });
  }
};

const listSettlements = async (req, res) => {
  const groupId = parseInt(req.params.groupId);

  try {
    const settlements = await prisma.settlement.findMany({
      where: { groupId },
      include: {
        payer: { select: { id: true, name: true } },
        payee: { select: { id: true, name: true } }
      },
      orderBy: { date: 'desc' }
    });

    return res.json(settlements);
  } catch (error) {
    console.error('List settlements error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

module.exports = {
  recordSettlement,
  listSettlements
};
