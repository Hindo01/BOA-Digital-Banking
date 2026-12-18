const fs = require('node:fs');
const path = require('node:path');
const PDFDocument = require('pdfkit');

const OFFICIAL_LOGO_PATH = path.resolve(__dirname, '../../../frontend/assets/logo-bank-of-africa.png');

function buildContractLines(application, termsVersion = '2026.1') {
  const personal = application.personalInformation || {};
  const pro = application.professionalInformation || {};
  const user = application.user || {};
  const offer = application.accountType || {};
  const card = application.bankCard;

  return {
    title: 'CONTRAT DE PRÉ-OUVERTURE DE COMPTE — BOA DIGITAL BANKING',
    subtitle: 'Document récapitulatif de pré-ouverture de compte en ligne',
    termsVersion,
    sections: [
      {
        heading: '1. Objet et cadre du document',
        body: [
          'Le présent document récapitule la demande de pré-ouverture de compte effectuée à distance sur la plateforme BOA Digital Banking.',
          'Ce dossier est soumis à vérification et validation par la banque avant toute activation définitive.',
        ],
      },
      {
        heading: '2. Identification du demandeur',
        body: [
          `Référence dossier : ${application.reference}   ·   Nom et prénom : ${user.lastName || ''} ${user.firstName || ''}`.trim(),
          `E-mail : ${personal.email || user.email || '—'}   ·   Téléphone : ${personal.phone || user.phone || '—'}`,
          `Naissance : ${personal.dateOfBirth ? new Date(personal.dateOfBirth).toISOString().slice(0, 10) : '—'} à ${personal.placeOfBirth || '—'}   ·   Nationalité : ${personal.nationality || '—'}`,
          `Adresse : ${personal.address || '—'}, ${personal.postalCode || ''} ${personal.city || ''} (${personal.country || 'Maroc'})`.trim(),
          `Situation pro. : ${pro.employmentStatus || '—'} (${pro.contractType || '—'})   ·   Profession : ${pro.occupation || '—'}   ·   Employeur : ${pro.employer || '—'}`,
          `Origine des fonds : ${pro.fundsOrigin || '—'}   ·   Objet : ${pro.purpose || '—'}   ·   Résidence fiscale : ${personal.taxResidenceCountry || personal.country || 'Maroc'}`,
        ],
      },
      {
        heading: '3. Offre et carte sélectionnées',
        body: [
          `Offre : ${offer.name || '—'} (${offer.code || '—'})   ·   Carte : ${card ? `${card.name} (${Number(card.priceMad)} DH/an)` : 'Aucune'}`,
          `Frais d’ouverture : ${Number(offer.openingFeeMad ?? 0)} DH   ·   Tenue de compte mensuelle : ${Number(offer.monthlyFeeMad ?? 0)} DH`,
          'Alimentation du compte : Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.',
        ],
      },
      {
        heading: '4. Conditions générales et conformité KYC',
        body: [
          'Le demandeur certifie sur l’honneur l’exactitude des informations personnelles, professionnelles et fiscales renseignées. Les justificatifs sont conservés de manière chiffrée à des fins de contrôle par un conseiller habilité.',
        ],
      },
      {
        heading: '5. Portée de la signature électronique',
        body: [
          'En signant électroniquement ci-dessous, le demandeur confirme son consentement explicite. Une signature tracée à l’écran constitue une signature électronique simple de démonstration (non qualifiée sans raccordement à un prestataire agréé).',
        ],
      },
    ],
  };
}

function formatContractPlainText(application, termsVersion = '2026.1') {
  const data = buildContractLines(application, termsVersion);
  const lines = [data.title, data.subtitle, `Version des conditions : ${data.termsVersion}`, ''];
  for (const section of data.sections) {
    lines.push(section.heading);
    lines.push(...section.body);
    lines.push('');
  }
  lines.push(`Date de génération : ${new Date().toISOString()}`);
  return lines.join('\n');
}

function generateContractPdfBuffer({ application, termsVersion = '2026.1', contentHash, signature = null, signaturePngBuffer = null }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      info: {
        Title: `Contrat ${application.reference}`,
        Author: 'BOA Digital Banking',
      },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const data = buildContractLines(application, termsVersion);

    // Header band with official logo on white contrast bar
    doc.rect(0, 0, doc.page.width, 76).fill('#073C70');
    doc.rect(40, 12, 172, 50).fill('#FFFFFF');
    if (fs.existsSync(OFFICIAL_LOGO_PATH)) {
      try {
        doc.image(OFFICIAL_LOGO_PATH, 46, 15, { fit: [160, 44], align: 'center', valign: 'center' });
      } catch {
        // Ignore image fallback
      }
    }
    doc.fillColor('#FFFFFF').fontSize(12).font('Helvetica-Bold').text('PRÉ-OUVERTURE DE COMPTE EN LIGNE', 226, 22);
    doc.fillColor('#D6E5F3').fontSize(8.5).font('Helvetica').text('BOA Digital Banking · Contrat client', 226, 40);
    doc.fillColor('#14263B');
    doc.y = 90;

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#073C70').text(data.title);
    doc.moveDown(0.15);
    doc.fontSize(7.8).font('Helvetica').fillColor('#5A6472')
      .text(`Référence : ${application.reference}   |   Conditions v${termsVersion}   |   Empreinte : ${contentHash}`);
    doc.moveDown(0.45);

    for (const section of data.sections) {
      if (doc.y > doc.page.height - 170) {
        doc.addPage();
      }
      doc.fontSize(9.6).font('Helvetica-Bold').fillColor('#073C70').text(section.heading);
      doc.moveDown(0.1);
      doc.fontSize(8.4).font('Helvetica').fillColor('#1D2B3A');
      for (const paragraph of section.body) {
        doc.text(paragraph, { lineGap: 1.2 });
        doc.moveDown(0.14);
      }
      doc.moveDown(0.28);
    }

    // Ensure signature box always fits cleanly without page break clipping
    const sigBoxHeight = 136;
    if (doc.y + sigBoxHeight + 10 > doc.page.height - 40) {
      doc.addPage();
    } else {
      doc.moveDown(0.25);
    }

    const boxX = 40;
    const boxY = doc.y;
    const boxW = doc.page.width - 80;

    doc.save();
    doc.rect(boxX, boxY, boxW, sigBoxHeight).fillAndStroke('#F8FBFD', '#CBD9E6');
    doc.restore();

    doc.fontSize(9.2).font('Helvetica-Bold').fillColor('#073C70')
      .text('Zone de signature électronique et preuve d’intégrité', boxX + 12, boxY + 9);

    if (signature) {
      const textWidth = boxW - 220;
      doc.fontSize(8.2).font('Helvetica').fillColor('#1D2B3A');
      doc.text(
        `Signataire : ${signature.signerName || `${application.user?.firstName || ''} ${application.user?.lastName || ''}`.trim()} (${signature.signerEmail || application.user?.email || ''})`,
        boxX + 12,
        boxY + 26,
        { width: textWidth },
      );
      doc.text(
        `Consentement : ${new Date(signature.consentedAt).toISOString()}`,
        boxX + 12,
        boxY + 42,
        { width: textWidth },
      );
      doc.text(
        `Date de signature : ${new Date(signature.signedAt).toISOString()}`,
        boxX + 12,
        boxY + 55,
        { width: textWidth },
      );
      doc.text(
        `Version : ${termsVersion} · Méthode : ${signature.method} (${signature.provider})`,
        boxX + 12,
        boxY + 68,
        { width: textWidth },
      );
      doc.text(
        `Portée : ${signature.legalStatus}`,
        boxX + 12,
        boxY + 81,
        { width: textWidth },
      );
      doc.fontSize(7.2).fillColor('#5A6472').text(
        `Empreinte d’audit (SHA-256) : ${signature.auditHash}`,
        boxX + 12,
        boxY + 96,
        { width: textWidth },
      );

      const imgFrameX = boxX + boxW - 198;
      const imgFrameY = boxY + 14;
      const imgFrameW = 186;
      const imgFrameH = 108;

      doc.save();
      doc.rect(imgFrameX, imgFrameY, imgFrameW, imgFrameH).fillAndStroke('#FFFFFF', '#9FB5CA');
      doc.restore();
      doc.fontSize(7).font('Helvetica-Bold').fillColor('#5A6472')
        .text('SIGNATURE ÉLECTRONIQUE DU CLIENT', imgFrameX + 6, imgFrameY + 5, { width: imgFrameW - 12, align: 'center' });

      if (signaturePngBuffer && Buffer.isBuffer(signaturePngBuffer) && signaturePngBuffer.length > 0) {
        doc.image(signaturePngBuffer, imgFrameX + 8, imgFrameY + 16, {
          fit: [imgFrameW - 16, imgFrameH - 22],
          align: 'center',
          valign: 'center',
        });
      }
    } else {
      doc.fontSize(8.4).font('Helvetica').fillColor('#5A6472')
        .text(
          'Contrat en attente de signature. Dessinez votre signature dans l’étape prévue pour générer votre contrat final signé.',
          boxX + 12,
          boxY + 32,
          { width: boxW - 24 },
        );
    }

    doc.end();
  });
}

module.exports = {
  buildContractLines,
  formatContractPlainText,
  generateContractPdfBuffer,
};
