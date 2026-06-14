const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const { calculateGroupBalances, simplifyDebts } = require('../services/debt.service');

const createGroup = async (req, res) => {
  const { name, description } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Group name is required.' });
  }

  try {
    const group = await prisma.group.create({
      data: {
        name,
        description,
        members: {
          create: {
            userId: req.user.id,
            joinedAt: new Date(),
            isActive: true
          }
        }
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, name: true, email: true }
            }
          }
        }
      }
    });

    return res.status(201).json(group);
  } catch (error) {
    console.error('Create group error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const listGroups = async (req, res) => {
  try {
    const memberships = await prisma.groupMember.findMany({
      where: { userId: req.user.id, isActive: true },
      include: {
        group: {
          include: {
            members: {
              include: {
                user: {
                  select: { id: true, name: true, email: true }
                }
              }
            }
          }
        }
      }
    });

    const groups = memberships.map(m => m.group);
    return res.json(groups);
  } catch (error) {
    console.error('List groups error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const getGroupDetails = async (req, res) => {
  const groupId = parseInt(req.params.id);

  try {
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, name: true, email: true }
            }
          }
        },
        expenses: {
          include: {
            paidBy: { select: { id: true, name: true } },
            participants: {
              include: { user: { select: { id: true, name: true } } }
            }
          },
          orderBy: { date: 'desc' }
        },
        settlements: {
          include: {
            payer: { select: { id: true, name: true } },
            payee: { select: { id: true, name: true } }
          },
          orderBy: { date: 'desc' }
        }
      }
    });

    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    // Check if current user is member
    const isMember = group.members.some(m => m.userId === req.user.id);
    if (!isMember) {
      return res.status(403).json({ error: 'Access denied. You are not a member of this group.' });
    }

    return res.json(group);
  } catch (error) {
    console.error('Get group details error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const addMember = async (req, res) => {
  const groupId = parseInt(req.params.id);
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Member email is required.' });
  }

  try {
    // Check if user exists
    let targetUser = await prisma.user.findUnique({ where: { email } });
    
    // If user does not exist, we automatically create a shadow user so the flow is smooth
    if (!targetUser) {
      const tempPassword = await bcrypt.hash('temp12345', 10);
      const tempName = email.split('@')[0];
      targetUser = await prisma.user.create({
        data: {
          email,
          name: tempName.charAt(0).toUpperCase() + tempName.slice(1),
          password: tempPassword
        }
      });
    }

    // Check if already member
    const existingMember = await prisma.groupMember.findUnique({
      where: {
        userId_groupId: {
          userId: targetUser.id,
          groupId
        }
      }
    });

    if (existingMember) {
      if (existingMember.isActive) {
        return res.status(400).json({ error: 'User is already a member of this group.' });
      } else {
        // Re-activate member (membership history updated)
        const updated = await prisma.groupMember.update({
          where: { id: existingMember.id },
          data: {
            isActive: true,
            joinedAt: new Date(),
            leftAt: null
          },
          include: {
            user: { select: { id: true, name: true, email: true } }
          }
        });
        return res.json(updated);
      }
    }

    const member = await prisma.groupMember.create({
      data: {
        userId: targetUser.id,
        groupId,
        joinedAt: new Date(),
        isActive: true
      },
      include: {
        user: { select: { id: true, name: true, email: true } }
      }
    });

    return res.status(201).json(member);
  } catch (error) {
    console.error('Add member error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const removeMember = async (req, res) => {
  const groupId = parseInt(req.params.id);
  const userId = parseInt(req.params.userId);

  try {
    const member = await prisma.groupMember.findUnique({
      where: {
        userId_groupId: {
          userId,
          groupId
        }
      }
    });

    if (!member || !member.isActive) {
      return res.status(400).json({ error: 'Member not active in group.' });
    }

    // Deactivate member instead of deleting (stores leave date in membership history)
    await prisma.groupMember.update({
      where: { id: member.id },
      data: {
        isActive: false,
        leftAt: new Date()
      }
    });

    return res.json({ message: 'Member removed successfully, leftAt logged.' });
  } catch (error) {
    console.error('Remove member error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

const getBalances = async (req, res) => {
  const groupId = parseInt(req.params.id);

  try {
    const balances = await calculateGroupBalances(groupId);
    return res.json(balances);
  } catch (error) {
    console.error('Get balances error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error.' });
  }
};

const getSimplifiedDebts = async (req, res) => {
  const groupId = parseInt(req.params.id);

  try {
    const balances = await calculateGroupBalances(groupId);
    const transactions = simplifyDebts(balances);
    return res.json(transactions);
  } catch (error) {
    console.error('Get simplified debts error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error.' });
  }
};

module.exports = {
  createGroup,
  listGroups,
  getGroupDetails,
  addMember,
  removeMember,
  getBalances,
  getSimplifiedDebts
};
