const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const getRates = async (req, res) => {
  try {
    const rates = await prisma.exchangeRate.findMany({
      orderBy: { effectiveDate: 'desc' }
    });
    return res.json(rates);
  } catch (error) {
    console.error('Get rates error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const createRate = async (req, res) => {
  const { currency, conversionRate, effectiveDate } = req.body;

  if (!currency || !conversionRate || !effectiveDate) {
    return res.status(400).json({ error: 'Please provide currency, conversionRate, and effectiveDate.' });
  }

  try {
    const rate = await prisma.exchangeRate.upsert({
      where: {
        currency_effectiveDate: {
          currency: currency.toUpperCase(),
          effectiveDate: new Date(effectiveDate)
        }
      },
      update: {
        conversionRate: parseFloat(conversionRate)
      },
      create: {
        currency: currency.toUpperCase(),
        conversionRate: parseFloat(conversionRate),
        effectiveDate: new Date(effectiveDate)
      }
    });

    return res.status(201).json(rate);
  } catch (error) {
    console.error('Create rate error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

module.exports = {
  getRates,
  createRate
};
