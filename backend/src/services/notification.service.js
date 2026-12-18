const prisma = require('../config/prisma');

async function createNotification({ tx = prisma, userId, title, message }) {
  if (!userId) return null;
  return tx.notification.create({
    data: { userId, title, message },
  });
}

module.exports = { createNotification };
