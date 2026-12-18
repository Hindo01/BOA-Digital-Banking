const prisma = require('../config/prisma');

const DEFAULT_OFFERS = [
  {
    code: 'RESIDENT',
    name: 'Marocains Résidents',
    description: 'Compte chèque complet pour particuliers, salariés et fonctionnaires résidant au Maroc.',
    targetAudience: 'Particuliers, salariés et fonctionnaires résidant au Maroc',
    fees: { openingFeeMad: 0, accountMonthlyMad: 25, firstDepositMinMad: 500, currency: 'MAD' },
    openingFeeMad: 0,
    monthlyFeeMad: 25,
    minInitialDepositMad: 500,
    conditions: {
      minAge: 18,
      residency: 'Résident au Maroc',
      requiredDocuments: ['CNI recto/verso', 'Justificatif de domicile', 'Justificatif de revenus (selon profil)'],
      initialDepositNote: 'Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.',
    },
    services: [
      'Banque à distance BMCE Direct (web & mobile)',
      'Retraits dans tout le réseau BOA',
      'Virements nationaux et prélèvements automatiques',
      'Notifications SMS et alertes en temps réel',
    ],
    benefits: [
      'Ouverture de dossier 100 % à distance',
      'Large choix de cartes nationales et internationales',
      'Épargne automatique programmable',
      'Accompagnement par un conseiller dédié',
    ],
    allowedCardCodes: ['AZUR', 'OPALE', 'GOLD', 'PLATINUM'],
    popular: true,
    sortOrder: 1,
    isDemo: true,
    active: true,
  },
  {
    code: 'YOUNG',
    name: 'Pack Jeunes',
    description: 'Offre pensée pour les étudiants, lycéens majeurs et jeunes actifs de moins de 25 ans.',
    targetAudience: 'Étudiants et jeunes actifs (18 à 25 ans)',
    fees: { openingFeeMad: 0, accountMonthlyMad: 0, firstDepositMinMad: 100, currency: 'MAD' },
    openingFeeMad: 0,
    monthlyFeeMad: 0,
    minInitialDepositMad: 100,
    conditions: {
      minAge: 18,
      maxAge: 25,
      residency: 'Résident au Maroc ou étudiant inscrit',
      requiredDocuments: ['CNI recto/verso', 'Justificatif de domicile'],
      initialDepositNote: 'Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.',
    },
    services: [
      'Tenue de compte gratuite',
      'Application mobile et suivi budgétaire',
      'Paiement sans contact et e-commerce activable',
      'Virements instantanés et alertes de solde',
    ],
    benefits: [
      'Zéro frais de tenue de compte',
      'Carte Jeune Multiservices à tarif préférentiel',
      'Exonération de frais sur opérations courantes de base',
      'Alimentation facile par virement familial',
    ],
    allowedCardCodes: ['YOUNG_CARD'],
    popular: false,
    sortOrder: 2,
    isDemo: true,
    active: true,
  },
  {
    code: 'MRE',
    name: 'Marocains du Monde (MRE)',
    description: 'Solution dédiée aux Marocains résidant à l’étranger pour gérer leurs comptes et transferts à distance.',
    targetAudience: 'Marocains résidant à l’étranger (MRE)',
    fees: { openingFeeMad: 0, accountMonthlyMad: 35, firstDepositMinMad: 1000, currency: 'MAD' },
    openingFeeMad: 0,
    monthlyFeeMad: 35,
    minInitialDepositMad: 1000,
    conditions: {
      minAge: 18,
      residency: 'Résident à l’étranger',
      requiredDocuments: ['CNI ou Passeport', 'Justificatif de domicile à l’étranger', 'Justificatif de revenus'],
      initialDepositNote: 'Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.',
    },
    services: [
      'Compte en Dirhams ou Dirhams Convertibles (selon éligibilité)',
      'Réception de transferts internationaux',
      'Gestion à distance via BMCE Direct International',
      'Assistance rapatriement et services dédiés MRE',
    ],
    benefits: [
      'Pré-ouverture sans déplacement depuis l’étranger',
      'Suivi en temps réel de l’état du dossier',
      'Conseiller spécialisé MRE et projets immobiliers',
      'Cartes adaptées aux séjours au Maroc et à l’international',
    ],
    allowedCardCodes: ['MRE_BLUE', 'MRE_VISA'],
    popular: false,
    sortOrder: 3,
    isDemo: true,
    active: true,
  },
  {
    code: 'BUSINESS',
    name: 'Compte Professionnel',
    description: 'Compte dédié aux professions libérales, indépendants et entrepreneurs.',
    targetAudience: 'Professions libérales, indépendants et auto-entrepreneurs',
    fees: { openingFeeMad: 0, accountMonthlyMad: 55, firstDepositMinMad: 2000, currency: 'MAD' },
    openingFeeMad: 0,
    monthlyFeeMad: 55,
    minInitialDepositMad: 2000,
    conditions: {
      minAge: 18,
      residency: 'Activité professionnelle au Maroc',
      requiredDocuments: ['CNI recto/verso', 'Justificatif de domicile', 'Justificatif d’activité / revenus'],
      initialDepositNote: 'Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.',
    },
    services: [
      'Séparation claire des flux personnels et professionnels',
      'Relevés téléchargeables pour suivi comptable',
      'Virements fournisseurs et encaissements',
      'Accès prioritaire conseiller affaires',
    ],
    benefits: [
      'Plafonds élevés adaptés à l’activité',
      'Cartes Business Pro et Business Exclusives',
      'Solutions monétiques et financement sur étude',
      'Protection juridique professionnelle en option',
    ],
    allowedCardCodes: ['BUSINESS_PRO', 'BUSINESS_EXCLUSIVE'],
    popular: false,
    sortOrder: 4,
    isDemo: true,
    active: true,
  },
];

const DEFAULT_CARDS = [
  {
    code: 'AZUR',
    name: 'Carte Azur',
    priceMad: 50,
    description: 'Carte nationale pratique pour paiements et retraits quotidiens au Maroc.',
    offerCodes: ['RESIDENT'],
    features: ['Retraits et paiements au Maroc', 'Sans contact', 'Plafonds ajustables'],
    isInternational: false,
    sortOrder: 1,
    active: true,
  },
  {
    code: 'OPALE',
    name: 'Carte Opale',
    priceMad: 200,
    description: 'Carte internationale polyvalente pour achats en magasin, e-commerce et voyages.',
    offerCodes: ['RESIDENT'],
    features: ['Paiements Maroc & International', 'E-commerce sécurisé 3DS', 'Assurance de base'],
    isInternational: true,
    sortOrder: 2,
    active: true,
  },
  {
    code: 'GOLD',
    name: 'Carte Gold',
    priceMad: 400,
    description: 'Plafonds confortables, garanties d’assurance voyage et avantages partenaires.',
    offerCodes: ['RESIDENT'],
    features: ['Plafonds élevés', 'Assurance voyage incluse', 'Assistance médicale à l’étranger'],
    isInternational: true,
    sortOrder: 3,
    active: true,
  },
  {
    code: 'PLATINUM',
    name: 'Carte Platinum',
    priceMad: 1000,
    description: 'Carte prestige avec accès salons VIP, conciergerie et plafonds supérieurs.',
    offerCodes: ['RESIDENT'],
    features: ['Accès salons aéroports VIP', 'Conciergerie dédiée', 'Plafonds premium'],
    isInternational: true,
    sortOrder: 4,
    active: true,
  },
  {
    code: 'YOUNG_CARD',
    name: 'Carte Jeune Multiservices',
    priceMad: 30,
    description: 'Carte sans contact pensée pour les étudiants et jeunes actifs.',
    offerCodes: ['YOUNG'],
    features: ['E-commerce Maroc & International', 'Tarif réduit étudiant', 'Alertes instantanées'],
    isInternational: true,
    sortOrder: 5,
    active: true,
  },
  {
    code: 'MRE_BLUE',
    name: 'Bleu Card',
    priceMad: 100,
    description: 'Carte dédiée aux séjours et opérations courantes au Maroc pour les MRE.',
    offerCodes: ['MRE'],
    features: ['Retraits réseau BOA', 'Liée au compte MRE', 'Suivi mobile international'],
    isInternational: false,
    sortOrder: 6,
    active: true,
  },
  {
    code: 'MRE_VISA',
    name: 'Visa First',
    priceMad: 600,
    description: 'Carte internationale haut de gamme avec assistance renforcée pour MRE.',
    offerCodes: ['MRE'],
    features: ['Plafonds internationaux', 'Assurance rapatriement', 'Assistance 24/7'],
    isInternational: true,
    sortOrder: 7,
    active: true,
  },
  {
    code: 'BUSINESS_PRO',
    name: 'Business Pro',
    priceMad: 300,
    description: 'Carte professionnelle pour dépenses courantes des indépendants et libéraux.',
    offerCodes: ['BUSINESS'],
    features: ['Suivi dépenses pro', 'Paiements & retraits pro', 'Plafonds adaptés'],
    isInternational: true,
    sortOrder: 8,
    active: true,
  },
  {
    code: 'BUSINESS_EXCLUSIVE',
    name: 'Business Exclusives',
    priceMad: 1000,
    description: 'Plafonds très élevés, assurances professionnelles et services VIP.',
    offerCodes: ['BUSINESS'],
    features: ['Plafonds très élevés', 'Assurances pro étendues', 'Services VIP'],
    isInternational: true,
    sortOrder: 9,
    active: true,
  },
];

let catalogEnsured = false;

async function ensureDefaultCatalog(force = false) {
  if (catalogEnsured && !force) return;
  for (const offer of DEFAULT_OFFERS) {
    const existing = await prisma.accountType.findUnique({ where: { code: offer.code } });
    if (!existing) {
      await prisma.accountType.create({ data: offer });
    } else if (!existing.targetAudience || !existing.services) {
      await prisma.accountType.update({
        where: { code: offer.code },
        data: {
          targetAudience: existing.targetAudience || offer.targetAudience,
          conditions: existing.conditions ?? offer.conditions,
          services: existing.services ?? offer.services,
          benefits: existing.benefits ?? offer.benefits,
          openingFeeMad: existing.openingFeeMad ?? offer.openingFeeMad,
          monthlyFeeMad: existing.monthlyFeeMad ?? offer.monthlyFeeMad,
          minInitialDepositMad: existing.minInitialDepositMad ?? offer.minInitialDepositMad,
          allowedCardCodes: existing.allowedCardCodes ?? offer.allowedCardCodes,
          popular: existing.popular || offer.popular,
          sortOrder: existing.sortOrder || offer.sortOrder,
        },
      });
    }
  }

  for (const card of DEFAULT_CARDS) {
    const existing = await prisma.bankCard.findUnique({ where: { code: card.code } });
    if (!existing) {
      await prisma.bankCard.create({ data: card });
    } else if (!existing.offerCodes || !existing.features) {
      await prisma.bankCard.update({
        where: { code: card.code },
        data: {
          offerCodes: existing.offerCodes ?? card.offerCodes,
          features: existing.features ?? card.features,
          isInternational: existing.isInternational || card.isInternational,
          sortOrder: existing.sortOrder || card.sortOrder,
        },
      });
    }
  }

  await prisma.bankTransferConfig.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      isOfficialConfigured: false,
      simulationEnabled: true,
      instructions:
        'Mode simulation académique actif : aucune coordonnée bancaire réelle n’est configurée. N’effectuez aucun virement réel et ne saisissez jamais vos identifiants bancaires personnels.',
    },
  });

  catalogEnsured = true;
}

module.exports = { DEFAULT_OFFERS, DEFAULT_CARDS, ensureDefaultCatalog };
