# BOA Digital Banking — Plateforme de pré-ouverture de compte 100 % en ligne

> **Avertissement académique** : Il s’agit d’un projet académique inspiré de **Bank of Africa**. Cette plateforme ne crée aucun véritable compte bancaire, ne réalise aucune opération bancaire réelle et n’est pas affiliée officiellement à Bank of Africa. N’utilisez aucune pièce d’identité réelle, mot de passe bancaire ou donnée de carte bancaire.

## Architecture du projet

### Backend (`backend/src/`)
- `server.js` : API Express sécurisée (`helmet`, `cors`, `express-session` PostgreSQL, `express-rate-limit`, CSRF).
- `routes/auth.js` : inscription sans OTP (téléphone optionnel), connexion e-mail/mot de passe, déconnexion, restauration de session (`/me`), lien de vérification d’e-mail optionnel, récupération de mot de passe (jeton local en dev, lien e-mail en prod).
- `routes/offers.js` : catalogue public des offres (`GET /api/offers`, `/accounts`, `/cards`) alimenté par PostgreSQL.
- `routes/applications.js` : gestion complète des dossiers clients, informations personnelles/pro/KYC, pièces chiffrées (CNI recto/verso, passeport, domicile, revenus, justificatif de virement), pré-contrôle OCR, demande de revue humaine, préparation/téléchargement de contrat PDF, signature électronique, déclaration de premier versement par virement, notifications et historique.
- `routes/admin.js` : espace conseiller/administrateur (recherche & filtres, inspection dossier, revue OCR/KYC, vérification signature & contrat PDF, rapprochement des virements par l’administrateur, demandes de pièces complémentaires, commentaires internes, journal d’audit, configuration des offres/tarifs et des coordonnées bancaires bénéficiaires).
- `services/` :
  - `catalog.service.js` : initialisation et synchronisation idempotente du catalogue d’offres et cartes.
  - `storage.service.js` : stockage privé chiffré AES-256-GCM avec vérification d’empreinte SHA-256 et type réel.
  - `ocr.service.js` : comparaison OCR (Tesseract.js client ou serveur) avec détection d’écarts et flag explicite de revue humaine (`isConclusiveProof: false`).
  - `pdf.service.js` : génération PDF (`pdfkit`) des contrats avant et après signature avec preuve d’intégrité.
  - `signature-provider.js` : architecture extensible (`LocalCanvasSignatureProvider` + point d’extension `QualifiedProviderStub`).
  - `payment-provider.js` : architecture extensible (`AcademicSimulationPaymentProvider` + point d’extension `ExternalBankApiPaymentProvider`).
  - `audit.service.js` & `notification.service.js` : journalisation des actions sensibles et notifications client.

### Base de données (`backend/prisma/schema.prisma`)
PostgreSQL avec Prisma ORM : `User`, `HttpSession`, `OtpChallenge`, `AccountType`, `BankCard`, `Application`, `PersonalInformation`, `ProfessionalInformation`, `IdentityDocument`, `OcrResult`, `KycVerification`, `Appointment`, `Contract`, `ElectronicSignature`, `Payment`, `PaymentReference`, `InitialDeposit`, `BankTransferConfig`, `ApplicationComment`, `Notification`, `AuditLog`.

### Frontend (`frontend/`)
- `index.html` + `js/landing.js` : page d’accueil bancaire publique (présentation, avantages, offres dynamiques, parcours, FAQ, assistance).
- `pages/login.html` + `js/auth.js` : connexion, inscription, réinitialisation de mot de passe et confirmation e-mail.
- `pages/open-account.html` + `js/journey.js` : parcours complet en 6 étapes avec reprise de dossier (`?appId=...`), upload/prévisualisation des pièces, OCR + correction/revue humaine, contrat PDF + signature canvas, déclaration de virement initial.
- `pages/dashboard.html` + `js/dashboard.js` : tableau de bord client (barre de progression, détails du dossier, documents, PDF contrat, statut virement, historique, notifications).
- `pages/advisor.html` + `js/advisor.js` : console Conseiller & Administrateur (recherche, revue KYC/OCR, rapprochement virement, commentaires internes, configuration des offres & RIB, journal d’audit).

## Prérequis et démarrage

1. **Démarrer PostgreSQL** :
   ```bash
   docker compose up -d db
   ```
2. **Configurer l’environnement** :
   Copier `.env.example` vers `backend/.env` et renseigner `SESSION_SECRET` (32+ caractères) et `PII_ENCRYPTION_KEY` (64 caractères hexadécimaux).
3. **Installer les dépendances, migrer et initialiser le catalogue** :
   ```bash
   cd backend
   npm install
   npx prisma migrate dev
   npm run db:seed
   ```
4. **Créer un compte Administrateur (optionnel)** :
   Définir `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_PASSWORD` (16+ caractères) puis exécuter :
   ```bash
   npm --prefix backend run admin:create
   ```
5. **Lancer l’application complète (démarrage unifié sans doublon)** :
   Depuis la racine du projet :
   ```bash
   npm run dev
   ```
   Cette commande vérifie PostgreSQL (`5433`), démarre l’API (`4000`) et le serveur frontend (`5500`) uniquement s’ils ne sont pas déjà actifs.
   - Accès recommandé (sans CORS, même origine) : `http://localhost:4000/`
   - Accès Live Server / frontend statique : `http://127.0.0.1:5500/frontend/index.html`

## Identité visuelle
Le logo officiel affiché (`frontend/assets/logo-bank-of-africa.png`) provient de la ressource officielle `https://bankofafrica.group/sites/default/files/2026-03/LogoBOA_SignatureVuk-removebg-preview.png` et est utilisé exclusivement dans un cadre académique avec la mention explicite « Projet académique – Prototype non officiel ».

## Tests automatisés

- Tests unitaires (validation, OCR, génération PDF, récupération admin) :
  ```bash
  npm test
  ```
- Test bout-en-bout API (nécessite PostgreSQL et l’API démarrée sur le port `4000`) :
  ```bash
  npm run test:smoke
  ```

## Sécurité et conformité (rappel)
Voir [SECURITE-ET-DONNEES.md](SECURITE-ET-DONNEES.md) pour les mesures implémentées et les prérequis avant tout usage avec de vraies données clients.
