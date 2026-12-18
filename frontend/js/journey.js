const STEP_TITLES = {
  1: 'Étape 1 sur 7 — Choix du compte',
  2: 'Étape 2 sur 7 — Informations personnelles',
  3: 'Étape 3 sur 7 — Informations professionnelles et financières',
  4: 'Étape 4 sur 7 — Documents d’identité',
  5: 'Étape 5 sur 7 — Vérification et récapitulatif',
  6: 'Étape 6 sur 7 — Contrat et signature électronique',
  7: 'Étape 7 sur 7 — Confirmation de la demande',
};

const state = {
  user: null,
  profile: null,
  offers: [],
  cards: [],
  selectedOfferCode: null,
  selectedCardCode: null,
  applicationId: null,
  application: null,
  currentContract: null,
  currentStep: 1,
  signatureDrawn: false,
};

const urlParams = new URLSearchParams(window.location.search);

function showError(msg) {
  const box = document.getElementById('globalAlert');
  document.getElementById('globalAlertText').textContent = msg;
  box.hidden = false;
  document.getElementById('globalSuccess').hidden = true;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showSuccess(msg) {
  const box = document.getElementById('globalSuccess');
  document.getElementById('globalSuccessText').textContent = msg;
  box.hidden = false;
  document.getElementById('globalAlert').hidden = true;
}

function clearMessages() {
  document.getElementById('globalAlert').hidden = true;
  document.getElementById('globalSuccess').hidden = true;
}

function showStep(stepNumber) {
  clearMessages();
  state.currentStep = stepNumber;
  document.getElementById('wizardCurrentHeading').textContent = STEP_TITLES[stepNumber] || '';
  for (let i = 1; i <= 7; i += 1) {
    document.getElementById(`stepPanel${i}`).hidden = i !== stepNumber;
  }
  document.querySelectorAll('.wizard-step-pill').forEach((pill) => {
    const s = Number(pill.dataset.step);
    pill.classList.toggle('active', s === stepNumber);
    pill.classList.toggle('done', s < stepNumber);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (stepNumber === 4) refreshMissingDocsAlert();
  if (stepNumber === 5) renderSummaryStep();
  if (stepNumber === 6) loadOrPrepareContract();
  if (stepNumber === 7) renderFinalConfirmation();
}

async function initJourney() {
  try {
    const me = await requireAuthenticatedClient('open');
    if (!me) return;
    state.user = me.user;
  } catch (err) {
    showError(err.message);
    return;
  }

  try {
    const [catalog, profileRes] = await Promise.all([
      apiRequest('/offers'),
      apiRequest('/auth/profile').catch(() => null),
    ]);
    state.offers = catalog.offers || [];
    state.cards = catalog.cards || [];
    state.profile = profileRes?.profile || null;
  } catch (err) {
    showError(err.message);
    return;
  }

  if (urlParams.get('new') === '1') {
    sessionStorage.removeItem('boa.applicationId');
  }

  const requestedAppId = urlParams.get('appId') || (urlParams.get('new') === '1' ? null : sessionStorage.getItem('boa.applicationId'));

  if (requestedAppId) {
    try {
      const res = await apiRequest(`/applications/${encodeURIComponent(requestedAppId)}`);
      if (res?.application) {
        hydrateFromApplication(res.application);
        renderOffersAndCards();
        showStep(determineResumeStep(res.application));
        return;
      }
    } catch {
      sessionStorage.removeItem('boa.applicationId');
    }
  }

  prefillFromProfile();
  renderOffersAndCards();
  showStep(1);
}

function prefillFromProfile() {
  const lp = state.profile?.latestPersonal || {};
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== undefined && val !== null && val !== '') el.value = val;
  };
  setVal('firstName', state.profile?.firstName || state.user?.firstName || '');
  setVal('lastName', state.profile?.lastName || state.user?.lastName || '');
  setVal('email', state.profile?.email || state.user?.email || '');
  setVal('phone', state.profile?.phone || state.user?.phone || '');
  if (lp.dateOfBirth) setVal('dateOfBirth', String(lp.dateOfBirth).slice(0, 10));
  setVal('placeOfBirth', lp.placeOfBirth);
  setVal('nationality', lp.nationality || 'Marocaine');
  setVal('maritalStatus', lp.maritalStatus);
  setVal('gender', lp.gender || 'NON_SPECIFIE');
  setVal('address', lp.address);
  setVal('city', lp.city);
  setVal('postalCode', lp.postalCode);
  setVal('country', lp.country || 'Maroc');
  setVal('taxResidency', lp.taxResidency || 'Résident fiscal au Maroc');
  setVal('taxResidenceCountry', lp.taxResidenceCountry || 'Maroc');
}

function determineResumeStep(app) {
  if (['SUBMITTED', 'APPROVED', 'REJECTED', 'UNDER_REVIEW'].includes(app.status)) return 7;
  if (app.contracts?.some((c) => Boolean(c.signature))) return 7;
  if (app.status === 'PENDING_SIGNATURE') return 6;
  if (app.status === 'DOCUMENTS_TO_CORRECT' || (app.personalInformation && app.professionalInformation)) return 4;
  if (app.personalInformation) return 3;
  if (app.accountType) return 2;
  return 1;
}

function hydrateFromApplication(app) {
  state.applicationId = app.id;
  state.application = app;
  sessionStorage.setItem('boa.applicationId', app.id);

  const badge = document.getElementById('dossierBadge');
  badge.textContent = `Dossier : ${app.reference}`;
  badge.hidden = false;

  state.selectedOfferCode = app.accountType?.code || null;
  state.selectedCardCode = app.bankCard?.code || null;

  prefillFromProfile();

  const p = app.personalInformation || {};
  const pro = app.professionalInformation || {};
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== undefined && val !== null && val !== '') el.value = val;
  };
  setVal('firstName', app.user?.firstName);
  setVal('lastName', app.user?.lastName);
  setVal('email', p.email || app.user?.email);
  setVal('phone', p.phone || app.user?.phone);
  if (p.dateOfBirth) setVal('dateOfBirth', String(p.dateOfBirth).slice(0, 10));
  setVal('placeOfBirth', p.placeOfBirth);
  setVal('nationality', p.nationality || 'Marocaine');
  setVal('gender', p.gender || 'NON_SPECIFIE');
  setVal('maritalStatus', p.maritalStatus);
  setVal('address', p.address);
  setVal('city', p.city);
  setVal('postalCode', p.postalCode);
  setVal('country', p.country || 'Maroc');
  setVal('taxResidency', p.taxResidency || 'Résident fiscal au Maroc');
  setVal('taxResidenceCountry', p.taxResidenceCountry || 'Maroc');
  document.getElementById('isPep').checked = Boolean(p.isPep);
  document.getElementById('usFatca').checked = Boolean(p.usFatca);

  setVal('employmentStatus', pro.employmentStatus);
  setVal('contractType', pro.contractType);
  setVal('occupation', pro.occupation);
  setVal('employer', pro.employer);
  setVal('sector', pro.sector);
  setVal('monthlyIncomeRange', pro.monthlyIncomeRange);
  if (pro.monthlyIncomeMad != null) setVal('monthlyIncomeMad', pro.monthlyIncomeMad);
  setVal('incomeSource', pro.incomeSource);
  setVal('fundsOrigin', pro.fundsOrigin);
  setVal('purpose', pro.purpose);

  renderUploadedDocsList(app.documents || []);
}

function renderOffersAndCards() {
  const offerGrid = document.getElementById('offerSelectGrid');
  offerGrid.innerHTML = state.offers.map((offer) => {
    const selected = state.selectedOfferCode === offer.code;
    return `
      <article class="offer-card ${selected ? 'selected' : ''}" onclick="selectOffer('${escapeHtml(offer.code)}')" style="cursor:pointer;">
        <div>
          ${offer.popular ? '<span class="badge badge-warn" style="margin-bottom:0.5rem;">Populaire</span>' : ''}
          <h3>${escapeHtml(offer.name)}</h3>
          <p style="margin:0; font-size:0.84rem; color:var(--boa-muted);">${escapeHtml(offer.targetAudience || offer.description)}</p>
          <div class="offer-meta">
            <div class="offer-meta-row"><span>Ouverture</span><strong>${Number(offer.openingFeeMad) === 0 ? 'Gratuit' : formatMad(offer.openingFeeMad)}</strong></div>
            <div class="offer-meta-row"><span>Tenue/mois</span><strong>${Number(offer.monthlyFeeMad) === 0 ? 'Gratuit' : formatMad(offer.monthlyFeeMad)}</strong></div>
          </div>
          <ul class="offer-list">
            ${(offer.services || []).slice(0, 3).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ul>
        </div>
        <button class="btn ${selected ? 'btn-accent' : 'btn-outline'} btn-sm" type="button" style="width:100%;">
          ${selected ? 'Offre sélectionnée ✓' : 'Choisir ce compte'}
        </button>
      </article>
    `;
  }).join('');

  const offer = state.offers.find((o) => o.code === state.selectedOfferCode);
  const condBox = document.getElementById('selectedOfferConditionsBox');
  const cardSection = document.getElementById('cardSelectSection');
  const cardGrid = document.getElementById('cardSelectGrid');

  if (!offer) {
    condBox.hidden = true;
    cardSection.hidden = true;
    document.getElementById('btnStep1Next').disabled = true;
    return;
  }

  const cond = offer.conditions || {};
  condBox.innerHTML = `
    <div>
      <strong>Conditions de l’offre ${escapeHtml(offer.name)} :</strong>
      ${escapeHtml(cond.residency || offer.targetAudience || '')} ·
      Âge min. ${cond.minAge || 18} ans ·
      ${escapeHtml(cond.initialDepositNote || 'Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.')}
    </div>
  `;
  condBox.hidden = false;

  document.getElementById('chosenOfferName').textContent = offer.name;
  cardSection.hidden = false;

  const eligibleCards = state.cards.filter((c) => {
    if (Array.isArray(offer.allowedCardCodes) && offer.allowedCardCodes.length) {
      return offer.allowedCardCodes.includes(c.code);
    }
    return true;
  });

  if (eligibleCards.length === 1 && !state.selectedCardCode) {
    state.selectedCardCode = eligibleCards[0].code;
  }

  cardGrid.innerHTML = eligibleCards.map((card) => {
    const selected = state.selectedCardCode === card.code;
    return `
      <article class="offer-card ${selected ? 'selected' : ''}" onclick="selectCard('${escapeHtml(card.code)}')" style="cursor:pointer;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
            <h4 style="margin:0; color:var(--boa-navy);">${escapeHtml(card.name)}</h4>
            <span class="badge badge-info">${formatMad(card.priceMad)}/an</span>
          </div>
          <p style="font-size:0.84rem; color:var(--boa-muted); margin:0.6rem 0;">${escapeHtml(card.description)}</p>
          <ul class="offer-list">
            ${(card.features || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
          </ul>
        </div>
        <button class="btn ${selected ? 'btn-accent' : 'btn-outline'} btn-sm" type="button" style="width:100%;">
          ${selected ? 'Carte sélectionnée ✓' : 'Sélectionner'}
        </button>
      </article>
    `;
  }).join('');

  document.getElementById('btnStep1Next').disabled = !(state.selectedOfferCode && state.selectedCardCode);
}

function selectOffer(offerCode) {
  state.selectedOfferCode = offerCode;
  const offer = state.offers.find((o) => o.code === offerCode);
  if (offer && Array.isArray(offer.allowedCardCodes) && !offer.allowedCardCodes.includes(state.selectedCardCode)) {
    state.selectedCardCode = offer.allowedCardCodes.length === 1 ? offer.allowedCardCodes[0] : null;
  }
  renderOffersAndCards();
}

function selectCard(cardCode) {
  state.selectedCardCode = cardCode;
  renderOffersAndCards();
}

document.getElementById('btnStep1Next').addEventListener('click', async () => {
  if (!state.selectedOfferCode || !state.selectedCardCode) return;
  const btn = document.getElementById('btnStep1Next');
  btn.disabled = true;
  try {
    let res;
    if (state.applicationId) {
      res = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/offer`, {
        method: 'PATCH',
        body: JSON.stringify({ accountCode: state.selectedOfferCode, cardCode: state.selectedCardCode }),
      });
    } else {
      res = await apiRequest('/applications', {
        method: 'POST',
        body: JSON.stringify({ accountCode: state.selectedOfferCode, cardCode: state.selectedCardCode }),
      });
    }
    hydrateFromApplication(res.application);
    showStep(2);
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('personalInfoForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.applicationId) return showError('Créez d’abord votre demande à l’étape 1.');
  if (!event.currentTarget.reportValidity()) return;

  const btn = document.getElementById('btnStep2Next');
  btn.disabled = true;
  const val = (id) => document.getElementById(id).value.trim();

  const personalPayload = {
    firstName: val('firstName'),
    lastName: val('lastName'),
    dateOfBirth: val('dateOfBirth'),
    placeOfBirth: val('placeOfBirth'),
    nationality: val('nationality'),
    gender: val('gender'),
    nationalId: val('nationalId'),
    maritalStatus: val('maritalStatus'),
    email: val('email'),
    phone: val('phone'),
    address: val('address'),
    city: val('city'),
    postalCode: val('postalCode'),
    country: val('country'),
    taxResidency: val('taxResidency') || 'Résident fiscal au Maroc',
    taxResidenceCountry: val('taxResidenceCountry') || 'Maroc',
    isPep: document.getElementById('isPep').checked,
    usFatca: document.getElementById('usFatca').checked,
    kycConsent: document.getElementById('kycConsent').checked,
  };

  try {
    await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/personal`, {
      method: 'PATCH',
      body: JSON.stringify(personalPayload),
    });
    const refreshed = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}`);
    hydrateFromApplication(refreshed.application);
    showStep(3);
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('professionalInfoForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.applicationId) return showError('Dossier introuvable.');
  if (!event.currentTarget.reportValidity()) return;

  const btn = document.getElementById('btnStep3Next');
  btn.disabled = true;
  const val = (id) => document.getElementById(id).value.trim();

  // Persist regulatory KYC fields alongside professional info
  const personalUpdate = {
    firstName: val('firstName'),
    lastName: val('lastName'),
    dateOfBirth: val('dateOfBirth'),
    placeOfBirth: val('placeOfBirth'),
    nationality: val('nationality'),
    gender: val('gender'),
    nationalId: val('nationalId'),
    maritalStatus: val('maritalStatus'),
    email: val('email'),
    phone: val('phone'),
    address: val('address'),
    city: val('city'),
    postalCode: val('postalCode'),
    country: val('country'),
    taxResidency: val('taxResidency'),
    taxResidenceCountry: val('taxResidenceCountry'),
    isPep: document.getElementById('isPep').checked,
    usFatca: document.getElementById('usFatca').checked,
    kycConsent: document.getElementById('kycConsent').checked,
  };

  const incomeNum = val('monthlyIncomeMad');
  const proPayload = {
    employmentStatus: val('employmentStatus'),
    contractType: val('contractType'),
    occupation: val('occupation'),
    employer: val('employer'),
    sector: val('sector'),
    monthlyIncomeRange: val('monthlyIncomeRange'),
    monthlyIncomeMad: incomeNum ? Number(incomeNum) : undefined,
    incomeSource: val('incomeSource'),
    fundsOrigin: val('fundsOrigin'),
    purpose: val('purpose'),
  };

  try {
    await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/personal`, {
      method: 'PATCH',
      body: JSON.stringify(personalUpdate),
    });
    await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/professional`, {
      method: 'PATCH',
      body: JSON.stringify(proPayload),
    });
    const refreshed = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}`);
    hydrateFromApplication(refreshed.application);
    showStep(4);
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
  }
});

async function handleDocUpload(input, docType) {
  const file = input.files?.[0];
  if (!file) return;
  if (!state.applicationId) {
    showError('Aucun dossier actif trouvé. Sélectionnez d’abord votre offre à l’étape 1.');
    input.value = '';
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showError('Échec de l’envoi du document : le fichier dépasse la limite autorisée de 5 Mo.');
    input.value = '';
    return;
  }
  const allowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
  const allowedExt = /\.(jpe?g|png|pdf)$/i.test(file.name);
  if (!allowedMime.includes(file.type) && !(file.type === '' && allowedExt)) {
    showError('Échec de l’envoi du document : format non supporté. Utilisez JPEG, PNG ou PDF.');
    input.value = '';
    return;
  }

  const labelEl = document.getElementById(`label_${docType}`);
  const previewEl = document.getElementById(`preview_${docType}`);
  clearMessages();
  if (labelEl) labelEl.textContent = `Document scanné localement (${file.name}) — envoi vers le serveur…`;

  if ((file.type.startsWith('image/') || /\.(jpe?g|png)$/i.test(file.name)) && previewEl) {
    const reader = new FileReader();
    reader.onload = (e) => {
      previewEl.src = e.target.result;
      previewEl.hidden = false;
    };
    reader.readAsDataURL(file);
  } else if (previewEl) {
    previewEl.hidden = true;
  }

  const form = new FormData();
  form.append('type', docType);
  form.append('document', file, file.name);

  try {
    const res = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/documents`, {
      method: 'POST',
      body: form,
    });
    if (!res?.document?.id) {
      throw new Error('Réponse inattendue du serveur : document non confirmé.');
    }
    if (labelEl) labelEl.textContent = `${res.document.originalName} · envoyé et enregistré ✓`;
    const refreshed = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}`);
    hydrateFromApplication(refreshed.application);
    refreshMissingDocsAlert();
    showSuccess(`Document envoyé et enregistré avec succès (${DOCUMENT_TYPE_LABELS[docType] || docType}).`);
  } catch (err) {
    if (err.isServerUnavailable) {
      if (labelEl) labelEl.textContent = 'Document scanné localement · serveur indisponible';
      showError(err.message);
    } else {
      if (labelEl) labelEl.textContent = 'Échec de l’envoi du document — réessayez';
      showError(`Échec de l’envoi du document : ${err.message}`);
    }
  }
}

function renderUploadedDocsList(docs) {
  const container = document.getElementById('uploadedDocsList');
  if (!docs.length) {
    container.innerHTML = '<p style="font-size:0.86rem; color:var(--boa-muted);">Aucun document importé pour l’instant.</p>';
    return;
  }
  container.innerHTML = `
    <h4 style="margin:0 0 0.5rem; color:var(--boa-navy);">Documents fournis (${docs.length})</h4>
    <div style="display:grid; gap:0.5rem;">
      ${docs.map((doc) => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; padding:0.65rem 0.9rem; border:1px solid var(--boa-line); border-radius:10px; background:#fff; font-size:0.86rem; flex-wrap:wrap;">
          <div>
            <strong>${escapeHtml(DOCUMENT_TYPE_LABELS[doc.type] || doc.type)}</strong> · ${escapeHtml(doc.originalName)}
            <span style="color:var(--boa-muted);">(${Math.round(doc.byteSize / 1024)} Ko)</span>
          </div>
          <div style="display:flex; gap:0.5rem;">
            <a class="btn btn-outline btn-sm" href="${API_BASE}/applications/${encodeURIComponent(state.applicationId)}/documents/${encodeURIComponent(doc.id)}?inline=1" target="_blank" rel="noopener">Aperçu</a>
            <button class="btn btn-danger btn-sm" type="button" onclick="deleteDocument('${escapeHtml(doc.id)}')">Supprimer</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

async function deleteDocument(docId) {
  try {
    await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/documents/${encodeURIComponent(docId)}`, {
      method: 'DELETE',
    });
    const refreshed = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}`);
    hydrateFromApplication(refreshed.application);
    refreshMissingDocsAlert();
  } catch (err) {
    showError(err.message);
  }
}

function refreshMissingDocsAlert() {
  const docs = state.application?.documents || [];
  const types = new Set(docs.map((d) => d.type));
  const missing = [];
  const hasId = (types.has('ID_FRONT') && types.has('ID_BACK')) || types.has('PASSPORT');
  if (!hasId) {
    if (!types.has('ID_FRONT')) missing.push('CNI Recto');
    if (!types.has('ID_BACK')) missing.push('CNI Verso');
  }
  if (!types.has('ADDRESS_PROOF')) missing.push('Justificatif de domicile');

  const banner = document.getElementById('missingDocsBanner');
  if (missing.length) {
    document.getElementById('missingDocsText').textContent = `Documents obligatoires manquants : ${missing.join(', ')}.`;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
  return missing;
}

async function runOcrComparison() {
  if (!state.applicationId) return;
  const btn = document.getElementById('btnRunOcr');
  btn.disabled = true;
  btn.textContent = 'Analyse OCR en cours…';

  let rawText = '';
  let confidence = null;
  let localScanOk = false;

  const frontFile = document.getElementById('file_ID_FRONT').files?.[0];
  if (frontFile && frontFile.type.startsWith('image/') && typeof Tesseract !== 'undefined') {
    try {
      const worker = await Tesseract.createWorker('fra');
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      const ret = await worker.recognize(frontFile);
      rawText = ret?.data?.text || '';
      confidence = typeof ret?.data?.confidence === 'number' ? ret.data.confidence : null;
      localScanOk = true;
      await worker.terminate();
    } catch {
      rawText = '';
    }
  }

  try {
    const res = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/ocr-verify`, {
      method: 'POST',
      body: JSON.stringify({
        rawText,
        confidence,
        runServerOcr: !rawText,
      }),
    });

    const panel = document.getElementById('ocrResultPanel');
    const mismatchBox = document.getElementById('ocrMismatchAlert');
    const okBox = document.getElementById('ocrOkAlert');
    panel.hidden = false;

    const mismatches = res.comparison?.mismatches || [];
    if (mismatches.length) {
      document.getElementById('ocrMismatchText').textContent =
        `Document scanné avec succès, mais des incohérences ont été détectées : ${mismatches.map((m) => m.reason).join(' ')} Vous pouvez corriger vos informations à l’étape 2.`;
      mismatchBox.hidden = false;
      okBox.hidden = true;
    } else {
      document.getElementById('ocrOkText').textContent =
        'Document scanné avec succès : les informations extraites par OCR concordent avec votre saisie. La vérification finale reste effectuée par un conseiller.';
      okBox.hidden = false;
      mismatchBox.hidden = true;
    }
    document.getElementById('ocrRawOutput').textContent = res.ocrResult?.rawText || '(Aucun texte brut extrait — vérification manuelle prévue)';
  } catch (err) {
    if (localScanOk) {
      const panel = document.getElementById('ocrResultPanel');
      panel.hidden = false;
      document.getElementById('ocrRawOutput').textContent = rawText || '(Aucun texte extrait)';
      showError(err.isServerUnavailable
        ? `Document scanné avec succès localement, mais serveur indisponible : ${err.message}`
        : `Document scanné avec succès localement, mais échec de l’enregistrement serveur : ${err.message}`);
    } else {
      showError(err.message);
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lancer le contrôle OCR';
  }
}

function proceedToSummaryStep() {
  const missing = refreshMissingDocsAlert();
  if (missing.length) {
    return showError(`Veuillez importer les documents manquants avant de continuer : ${missing.join(', ')}.`);
  }
  showStep(5);
}

function renderSummaryStep() {
  const app = state.application;
  if (!app) return;
  const p = app.personalInformation || {};
  const pro = app.professionalInformation || {};
  const docs = app.documents || [];
  const container = document.getElementById('summaryContent');

  container.innerHTML = `
    <div class="card" style="padding:1rem; background:#f8fbfd;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
        <h3 style="margin:0; color:var(--boa-navy);">Offre bancaire choisie</h3>
        <button class="btn btn-outline btn-sm" type="button" onclick="showStep(1)">Modifier</button>
      </div>
      <p style="margin:0.25rem 0; font-size:0.88rem;"><strong>Compte :</strong> ${escapeHtml(app.accountType?.name || '—')}</p>
      <p style="margin:0.25rem 0; font-size:0.88rem;"><strong>Carte :</strong> ${escapeHtml(app.bankCard?.name || 'Aucune')} (${formatMad(app.bankCard?.priceMad || 0)}/an)</p>
      <p style="margin:0.25rem 0; font-size:0.84rem; color:var(--boa-muted);">Frais d’ouverture : ${Number(app.accountType?.openingFeeMad || 0) === 0 ? 'Gratuit' : formatMad(app.accountType?.openingFeeMad)}</p>
    </div>

    <div class="card" style="padding:1rem; background:#f8fbfd;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
        <h3 style="margin:0; color:var(--boa-navy);">Informations personnelles</h3>
        <button class="btn btn-outline btn-sm" type="button" onclick="showStep(2)">Modifier</button>
      </div>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Identité :</strong> ${escapeHtml(app.user?.lastName)} ${escapeHtml(app.user?.firstName)}</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Naissance :</strong> ${p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '—'} à ${escapeHtml(p.placeOfBirth || '—')}</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Nationalité :</strong> ${escapeHtml(p.nationality || '—')}</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Adresse :</strong> ${escapeHtml(p.address || '—')}, ${escapeHtml(p.city || '—')} (${escapeHtml(p.country || '—')})</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Contact :</strong> ${escapeHtml(p.phone || '—')} · ${escapeHtml(p.email || '—')}</p>
    </div>

    <div class="card" style="padding:1rem; background:#f8fbfd;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
        <h3 style="margin:0; color:var(--boa-navy);">Informations professionnelles</h3>
        <button class="btn btn-outline btn-sm" type="button" onclick="showStep(3)">Modifier</button>
      </div>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Profession :</strong> ${escapeHtml(pro.occupation || '—')} (${escapeHtml(pro.employmentStatus || '—')})</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Employeur :</strong> ${escapeHtml(pro.employer || '—')} (${escapeHtml(pro.contractType || '—')})</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Revenus :</strong> ${escapeHtml(pro.monthlyIncomeRange || '—')}</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Origine des fonds :</strong> ${escapeHtml(pro.fundsOrigin || '—')}</p>
      <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Objet & Fiscalité :</strong> ${escapeHtml(pro.purpose || '—')} · ${escapeHtml(p.taxResidenceCountry || 'Maroc')}</p>
    </div>

    <div class="card" style="padding:1rem; background:#f8fbfd;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
        <h3 style="margin:0; color:var(--boa-navy);">Documents fournis (${docs.length})</h3>
        <button class="btn btn-outline btn-sm" type="button" onclick="showStep(4)">Modifier</button>
      </div>
      <ul style="margin:0.35rem 0 0; padding-left:1.1rem; font-size:0.85rem; display:grid; gap:0.25rem;">
        ${docs.map((d) => `<li><strong>${escapeHtml(DOCUMENT_TYPE_LABELS[d.type] || d.type)}</strong> — ${escapeHtml(d.originalName)}</li>`).join('') || '<li>Aucun document</li>'}
      </ul>
    </div>
  `;
}

// Step 6: Contract & Electronic Signature
async function loadOrPrepareContract() {
  if (!state.applicationId) return;
  try {
    const res = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/contract`, {
      method: 'POST',
      body: '{}',
    });
    state.currentContract = res.contract;
    document.getElementById('contractPreviewText').textContent = res.contract.content;
    document.getElementById('contractDigestInfo').textContent =
      `Version ${res.contract.version} (Conditions v${res.contract.termsVersion}) · Empreinte SHA-256 : ${res.contract.contentHash}`;

    const pdfDownloadUrl = `${API_BASE}/applications/${encodeURIComponent(state.applicationId)}/contract/${encodeURIComponent(res.contract.id)}/pdf`;
    document.getElementById('downloadUnsignedPdfBtn').href = pdfDownloadUrl;
    document.getElementById('downloadSignedPdfBtn').href = pdfDownloadUrl;

    if (res.contract.signed) {
      document.getElementById('preSignSection').hidden = true;
      document.getElementById('signedSuccessBox').hidden = false;
      await loadSignedPdfPreview(res.contract.id);
      document.getElementById('btnSignContract').hidden = true;
      document.getElementById('btnGoToConfirmation').hidden = false;
    } else {
      document.getElementById('preSignSection').hidden = false;
      document.getElementById('signedSuccessBox').hidden = true;
      document.getElementById('btnSignContract').hidden = false;
      document.getElementById('btnGoToConfirmation').hidden = true;
    }
  } catch (err) {
    showError(err.message);
  }
}

const sigCanvas = document.getElementById('signaturePad');
const sigCtx = sigCanvas.getContext('2d');
let isDrawing = false;
sigCtx.lineWidth = 4;
sigCtx.lineCap = 'round';
sigCtx.lineJoin = 'round';
sigCtx.strokeStyle = '#073c70';

function canvasPoint(e) {
  const rect = sigCanvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (sigCanvas.width / rect.width),
    y: (e.clientY - rect.top) * (sigCanvas.height / rect.height),
  };
}

sigCanvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sigCanvas.setPointerCapture(e.pointerId);
  const pt = canvasPoint(e);
  sigCtx.beginPath();
  sigCtx.moveTo(pt.x, pt.y);
  isDrawing = true;
});

sigCanvas.addEventListener('pointermove', (e) => {
  if (!isDrawing) return;
  const pt = canvasPoint(e);
  sigCtx.lineTo(pt.x, pt.y);
  sigCtx.stroke();
  state.signatureDrawn = true;
  document.getElementById('signatureStatusText').textContent = 'Signature tracée ✓';
});

sigCanvas.addEventListener('pointerup', () => { isDrawing = false; });
sigCanvas.addEventListener('pointercancel', () => { isDrawing = false; });

function getSignatureBoundingBox() {
  const { width, height } = sigCanvas;
  const imgData = sigCtx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let count = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = imgData[(y * width + x) * 4 + 3];
      if (alpha > 15) {
        count += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (count < 25 || maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX, maxY, count };
}

function hasVisibleSignaturePixels() {
  return Boolean(getSignatureBoundingBox());
}

function extractCroppedSignaturePngDataUrl() {
  const box = getSignatureBoundingBox();
  if (!box) return null;
  const pad = 14;
  const sx = Math.max(0, box.minX - pad);
  const sy = Math.max(0, box.minY - pad);
  const sw = Math.min(sigCanvas.width - sx, (box.maxX - box.minX + 1) + pad * 2);
  const sh = Math.min(sigCanvas.height - sy, (box.maxY - box.minY + 1) + pad * 2);

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = Math.max(120, sw);
  exportCanvas.height = Math.max(60, sh);
  const ctx = exportCanvas.getContext('2d');
  ctx.clearRect(0, 0, exportCanvas.width, exportCanvas.height);
  const dx = Math.floor((exportCanvas.width - sw) / 2);
  const dy = Math.floor((exportCanvas.height - sh) / 2);
  ctx.drawImage(sigCanvas, sx, sy, sw, sh, dx, dy, sw, sh);
  return exportCanvas.toDataURL('image/png');
}

let activePdfBlobUrl = null;
async function loadSignedPdfPreview(contractId) {
  const viewer = document.getElementById('signedPdfViewer');
  const inlineUrl = `${API_BASE}/applications/${encodeURIComponent(state.applicationId)}/contract/${encodeURIComponent(contractId)}/pdf?inline=1&t=${Date.now()}`;
  try {
    const res = await fetch(inlineUrl, { credentials: 'include' });
    if (!res.ok) throw new Error('PDF preview fetch failed');
    const blob = await res.blob();
    if (activePdfBlobUrl) URL.revokeObjectURL(activePdfBlobUrl);
    activePdfBlobUrl = URL.createObjectURL(blob);
    viewer.src = activePdfBlobUrl;
  } catch {
    viewer.src = inlineUrl;
  }
}

function clearSignaturePad() {
  sigCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
  state.signatureDrawn = false;
  document.getElementById('signatureStatusText').textContent = '';
}

async function submitElectronicSignature() {
  if (!state.currentContract) return showError('Contrat non chargé.');
  if (!document.getElementById('termsCheck').checked) return showError('Veuillez accepter les conditions du contrat.');
  if (!document.getElementById('intentCheck').checked) return showError('Veuillez confirmer votre intention de signer.');
  const signatureData = extractCroppedSignaturePngDataUrl();
  if (!state.signatureDrawn || !signatureData) {
    return showError('Votre zone de signature est vide. Veuillez dessiner votre signature complète.');
  }

  const btn = document.getElementById('btnSignContract');
  btn.disabled = true;
  try {
    const res = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}/signature`, {
      method: 'POST',
      body: JSON.stringify({
        contractId: state.currentContract.id,
        consent: true,
        intentConfirmed: true,
        signatureData,
      }),
    });

    const refreshed = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}`);
    hydrateFromApplication(refreshed.application);

    const pdfDownloadUrl = `${API_BASE}/applications/${encodeURIComponent(state.applicationId)}/contract/${encodeURIComponent(state.currentContract.id)}/pdf`;
    document.getElementById('downloadSignedPdfBtn').href = pdfDownloadUrl;
    await loadSignedPdfPreview(state.currentContract.id);

    document.getElementById('signedSuccessMsg').textContent =
      `Contrat signé le ${formatDateTime(res.signature.signedAt)} · Empreinte SHA-256 : ${res.signature.auditHash.slice(0, 20)}…`;
    document.getElementById('preSignSection').hidden = true;
    document.getElementById('signedSuccessBox').hidden = false;
    document.getElementById('btnSignContract').hidden = true;
    document.getElementById('btnGoToConfirmation').hidden = false;
    showSuccess('Signature électronique enregistrée et intégrée dans votre contrat PDF final.');
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
  }
}

async function renderFinalConfirmation() {
  if (!state.applicationId) return;
  try {
    const res = await apiRequest(`/applications/${encodeURIComponent(state.applicationId)}`);
    const app = res.application;
    state.application = app;
    document.getElementById('finalAppRef').textContent = app.reference;
    document.getElementById('finalOfferSummary').textContent = `${app.accountType?.name || '—'} · ${app.bankCard?.name || 'Sans carte'}`;
    document.getElementById('finalAppStatus').textContent = APPLICATION_STATUS_META[app.status]?.label || app.status;
    const contract = app.contracts?.find((c) => Boolean(c.signature)) || app.contracts?.[0];
    if (contract) {
      document.getElementById('finalDownloadContractBtn').href =
        `${API_BASE}/applications/${encodeURIComponent(app.id)}/contract/${encodeURIComponent(contract.id)}/pdf`;
      document.getElementById('finalDownloadContractBtn').hidden = false;
    } else {
      document.getElementById('finalDownloadContractBtn').hidden = true;
    }
  } catch {
    // ignore
  }
}

initJourney();
