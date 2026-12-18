const { Router } = require('express');
const prisma = require('../config/prisma');
const { ensureDefaultCatalog } = require('../services/catalog.service');

const router = Router();

function serializeOffer(offer) {
  return {
    id: offer.id,
    code: offer.code,
    name: offer.name,
    description: offer.description,
    targetAudience: offer.targetAudience,
    fees: offer.fees,
    openingFeeMad: Number(offer.openingFeeMad ?? 0),
    monthlyFeeMad: Number(offer.monthlyFeeMad ?? 0),
    minInitialDepositMad: Number(offer.minInitialDepositMad ?? 500),
    conditions: offer.conditions || {},
    services: Array.isArray(offer.services) ? offer.services : [],
    benefits: Array.isArray(offer.benefits) ? offer.benefits : [],
    allowedCardCodes: Array.isArray(offer.allowedCardCodes) ? offer.allowedCardCodes : [],
    popular: Boolean(offer.popular),
    sortOrder: offer.sortOrder ?? 0,
    isDemo: offer.isDemo,
    active: offer.active,
  };
}

function serializeCard(card) {
  return {
    id: card.id,
    code: card.code,
    name: card.name,
    priceMad: Number(card.priceMad),
    description: card.description,
    offerCodes: Array.isArray(card.offerCodes) ? card.offerCodes : [],
    features: Array.isArray(card.features) ? card.features : [],
    isInternational: Boolean(card.isInternational),
    sortOrder: card.sortOrder ?? 0,
    active: card.active,
  };
}

router.get('/offers', async (_req, res, next) => {
  try {
    await ensureDefaultCatalog();
    const [offers, cards] = await Promise.all([
      prisma.accountType.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      prisma.bankCard.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { priceMad: 'asc' }] }),
    ]);
    res.json({
      demo: true,
      offers: offers.map(serializeOffer),
      cards: cards.map(serializeCard),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/accounts', async (_req, res, next) => {
  try {
    await ensureDefaultCatalog();
    const offers = await prisma.accountType.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    res.json({ demo: true, offers: offers.map(serializeOffer) });
  } catch (err) {
    next(err);
  }
});

router.get('/cards', async (_req, res, next) => {
  try {
    await ensureDefaultCatalog();
    const cards = await prisma.bankCard.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { priceMad: 'asc' }] });
    res.json({ demo: true, cards: cards.map(serializeCard) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.serializeOffer = serializeOffer;
module.exports.serializeCard = serializeCard;
