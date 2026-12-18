# Sécurité et données réelles — état de préparation

## Décision actuelle

**Cette version est réservée aux essais avec des données fictives.** Ne la mettez pas en ligne pour des clients et ne collectez pas de CNI, justificatif, mot de passe bancaire, biométrie ou versement réel. Un prototype local, même chiffré, ne constitue pas une application bancaire homologuée.

## Éléments déjà présents dans le prototype

- Authentification par session serveur, mot de passe haché, jeton CSRF, limitation des tentatives et contrôle des rôles côté API.
- Chiffrement AES-GCM des identifiants et fichiers sensibles au repos dans le prototype; les clés sont séparées du dépôt.
- Fichiers non servis comme contenus publics; les téléchargements passent par contrôle de session et de dossier.
- L’inscription et la connexion ne dépendent pas d’OTP ni d’un fournisseur de messagerie.
- La récupération utilise un jeton aléatoire haché, à usage unique et à durée limitée; le jeton local n’est retourné qu’en `development`, tandis que la production utilise un lien envoyé par e-mail.

## Bloqueurs avant une expérimentation avec de vrais clients

1. **Autorisation de la banque** : revue par les équipes sécurité, architecture, conformité, juridique et protection des données de BANK OF AFRICA; définition écrite des rôles, finalités, catégories, destinataires, durées de conservation et procédures de droits/incidents.
2. **Cadre CNDP** : déterminer avec le responsable de traitement de la banque les déclarations/autorisations requises avant mise en œuvre. La CNDP indique que les traitements sont généralement soumis à déclaration préalable ou autorisation, et qu’un transfert à l’étranger suit des règles spécifiques. L’hébergement et les prestataires doivent donc être validés avant tout envoi de données.
3. **Infrastructure approuvée** : déploiement dans l’environnement choisi par la banque, TLS de bout en bout, réseau privé, gestion de secrets et clés par service approuvé, chiffrement des bases/sauvegardes, rotation et restauration éprouvée. Ne pas utiliser le conteneur PostgreSQL local ni `private-storage` comme environnement client.
4. **Parcours réel** : fournisseur e-mail de récupération validé; règles fortes de vérification identité et anti-fraude; connexion aux API bancaires autorisées; aucun paiement réel sans intégration de paiement agréée et parcours de rapprochement contrôlé.
5. **Données et pièces** : stockage privé approuvé, antivirus/inspection de contenu, politique de rétention et purge, accès minimal, traçabilité protégée, sauvegardes et procédure d’incident. Vérifier le chiffrement des sauvegardes et la gestion des clés indépendamment du code applicatif.
6. **Contrôles avant ouverture** : revue de code, analyse des dépendances, tests d’intrusion indépendants, tests d’accès horizontal/vertical, gestion des vulnérabilités, supervision sans PII dans les journaux, plan de réponse aux incidents et validation écrite des responsables bancaires.

## Règle de présentation

Présenter l’application comme une **maquette technique non affiliée, avec parcours et opérations simulés**. Pour une démonstration, employer des noms, numéros, documents et contacts entièrement fictifs. Le message de prudence à l’écran reste actif tant que la banque n’a pas approuvé le traitement et l’environnement cible.

## Références réglementaires à faire valider par la banque

- [CNDP — formalités](https://www.cndp.ma/formalites/)
- [CNDP — transfert de données à l’étranger](https://www.cndp.ma/transfert-de-donnees-a-letranger/)
- [Loi marocaine 09-08 (CNDP)](https://www.cndp.ma/wp-content/uploads/2023/11/Loi-09-08-Fr.pdf)

Cette liste n’est pas un avis juridique ni une décision de conformité. La banque et ses conseils doivent confirmer les exigences applicables à ce traitement précis.
