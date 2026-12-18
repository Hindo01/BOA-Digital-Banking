let staffProfile = null;

function showStaffError(msg) {
  document.getElementById('staffErrorText').textContent = msg;
  document.getElementById('staffError').hidden = false;
  document.getElementById('staffNotice').hidden = true;
}

function showStaffNotice(msg) {
  document.getElementById('staffNoticeText').textContent = msg;
  document.getElementById('staffNotice').hidden = false;
  document.getElementById('staffError').hidden = true;
}

function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      ['dossiers', 'offers', 'audit'].forEach((name) => {
        document.getElementById(`tabPanel_${name}`).hidden = name !== target;
      });
      if (target === 'offers') loadAdminOffers();
      if (target === 'audit') loadGlobalAudit();
    });
  });
}

async function initStaffPortal() {
  setupTabs();
  try {
    const me = await apiRequest('/auth/me');
    staffProfile = me.user;
    if (!['ADMIN', 'ADVISOR'].includes(staffProfile.role)) {
      showStaffError('Cet espace est réservé aux conseillers et administrateurs.');
      return;
    }
    document.getElementById('staffRoleBadge').textContent = `${staffProfile.role} · ${staffProfile.firstName}`;
    if (staffProfile.role === 'ADMIN') {
      document.getElementById('tabBtnOffers').hidden = false;
    }
    await loadStaffApplications();
  } catch (err) {
    if (err.status === 401) {
      window.location.replace('login.html?next=advisor.html');
      return;
    }
    showStaffError(err.message);
  }
}

async function loadStaffApplications() {
  const container = document.getElementById('staffApplications');
  const q = document.getElementById('searchQuery').value.trim();
  const status = document.getElementById('statusFilter').value;
  const params = new URLSearchParams({ take: '50' });
  if (q) params.set('q', q);
  if (status) params.set('status', status);

  try {
    const result = await apiRequest(`/admin/applications?${params.toString()}`);
    const apps = result.applications || [];
    if (!apps.length) {
      container.innerHTML = '<div class="alert alert-info">Aucun dossier correspondant aux critères.</div>';
      return;
    }
    container.replaceChildren(...apps.map((app) => renderApplicationCard(app)));
  } catch (err) {
    showStaffError(err.message);
  }
}

function renderApplicationCard(app) {
  const card = document.createElement('article');
  card.className = 'card';
  const isAdmin = staffProfile.role === 'ADMIN';
  const meta = APPLICATION_STATUS_META[app.status] || { label: app.status, badge: 'badge-info' };
  const p = app.personalInformation || {};
  const pro = app.professionalInformation || {};
  const ocr = app.ocrResults?.[0];
  const kyc = app.kycVerifications?.[0];
  const contract = app.contracts?.find((c) => Boolean(c.signature)) || app.contracts?.[0];
  const sig = contract?.signature;

  const statusChoices = [
    'SUBMITTED',
    'PENDING_VERIFICATION',
    'DOCUMENTS_TO_CORRECT',
    'PENDING_ADVISOR',
    'UNDER_REVIEW',
  ];
  if (isAdmin) statusChoices.push('APPROVED', 'REJECTED');

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:1rem; flex-wrap:wrap; margin-bottom:0.85rem;">
      <div>
        <div style="font-size:0.78rem; font-weight:800; color:var(--boa-teal);">${escapeHtml(app.reference)} · Créé le ${formatDateTime(app.createdAt)}</div>
        <h2 style="margin:0.2rem 0; color:var(--boa-navy);">${escapeHtml(app.user.firstName)} ${escapeHtml(app.user.lastName)}</h2>
        <div style="font-size:0.85rem; color:var(--boa-muted);">${escapeHtml(app.user.email)} · ${escapeHtml(p.phone || app.user.phone || 'Téléphone non renseigné')}</div>
      </div>
      <span class="badge ${meta.badge}">${escapeHtml(meta.label)}</span>
    </div>

    <div class="grid-3" style="margin-bottom:1rem;">
      <div style="background:#f8fbfd; border:1px solid var(--boa-line); border-radius:12px; padding:0.85rem; font-size:0.83rem;">
        <strong style="color:var(--boa-navy);">Identité, KYC & Offre</strong>
        <p style="margin:0.35rem 0;">Offre : <strong>${escapeHtml(app.accountType?.name)}</strong> (${escapeHtml(app.bankCard?.name || 'Sans carte')})</p>
        <p style="margin:0.25rem 0;">Adresse : ${escapeHtml(p.address || '—')}, ${escapeHtml(p.city || '—')} (${escapeHtml(p.country || '—')})</p>
        <p style="margin:0.25rem 0;">Résidence fiscale : ${escapeHtml(p.taxResidenceCountry || '—')} · PPE : ${p.isPep ? 'Oui' : 'Non'} · FATCA : ${p.usFatca ? 'Oui' : 'Non'}</p>
        <p style="margin:0.25rem 0;">Pro : ${escapeHtml(pro.employmentStatus || '—')} (${escapeHtml(pro.contractType || '—')}) · ${escapeHtml(pro.occupation || '—')}</p>
        <p style="margin:0.25rem 0;">Origine fonds : ${escapeHtml(pro.fundsOrigin || '—')}</p>
      </div>

      <div style="background:#f8fbfd; border:1px solid var(--boa-line); border-radius:12px; padding:0.85rem; font-size:0.83rem;">
        <strong style="color:var(--boa-navy);">Documents & Vérification OCR/KYC</strong>
        <ul style="margin:0.4rem 0; padding-left:1.1rem;">
          ${(app.documents || []).filter((d) => d.type !== 'TRANSFER_PROOF').map((doc) => `
            <li>
              ${escapeHtml(DOCUMENT_TYPE_LABELS[doc.type] || doc.type)} :
              <a href="${API_BASE}/admin/applications/${encodeURIComponent(app.id)}/documents/${encodeURIComponent(doc.id)}?inline=1" target="_blank" rel="noopener">Voir</a> /
              <a href="${API_BASE}/admin/applications/${encodeURIComponent(app.id)}/documents/${encodeURIComponent(doc.id)}" target="_blank" rel="noopener">Télécharger</a>
            </li>
          `).join('') || '<li>Aucun document</li>'}
        </ul>
        <p style="margin:0.35rem 0;"><strong>OCR :</strong> ${ocr ? `${ocr.mismatches?.length || 0} écart(s), confiance ${ocr.confidence ?? '—'}%` : 'Non exécuté'}</p>
        <p style="margin:0.25rem 0;"><strong>KYC :</strong> ${kyc ? escapeHtml(kyc.status) : 'En attente'}</p>
      </div>

      <div style="background:#f8fbfd; border:1px solid var(--boa-line); border-radius:12px; padding:0.85rem; font-size:0.83rem;">
        <strong style="color:var(--boa-navy);">Contrat & Signature électronique</strong>
        <p style="margin:0.35rem 0;"><strong>Statut contrat :</strong> ${sig ? `Signé le ${formatDateTime(sig.signedAt)}` : contract ? 'Préparé (non signé)' : 'Non généré'}</p>
        ${sig ? `
          <p style="margin:0.25rem 0;">Méthode : ${escapeHtml(sig.method)} (${escapeHtml(sig.provider)})</p>
          <p style="margin:0.25rem 0;">Empreinte SHA-256 : <code>${escapeHtml(sig.auditHash.slice(0, 18))}…</code></p>
        ` : ''}
        ${contract ? `
          <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-top:0.5rem;">
            <a class="btn btn-outline btn-sm" href="${API_BASE}/admin/applications/${encodeURIComponent(app.id)}/contracts/${encodeURIComponent(contract.id)}/pdf?inline=1" target="_blank" rel="noopener">Voir le PDF</a>
            <a class="btn btn-primary btn-sm" href="${API_BASE}/admin/applications/${encodeURIComponent(app.id)}/contracts/${encodeURIComponent(contract.id)}/pdf" target="_blank" rel="noopener">Télécharger PDF</a>
          </div>
        ` : ''}
      </div>
    </div>

    ${ocr?.rawText ? `
      <details style="margin-bottom:0.85rem;">
        <summary style="cursor:pointer; font-size:0.82rem; font-weight:700; color:var(--boa-navy);">Données extraites par OCR & écarts détectés</summary>
        <pre class="contract-preview" style="margin-top:0.45rem; max-height:140px;">${escapeHtml(JSON.stringify({ mismatches: ocr.mismatches, rawText: ocr.rawText }, null, 2))}</pre>
      </details>
    ` : ''}

    <div class="grid-2" style="border-top:1px solid var(--boa-line); padding-top:0.9rem;">
      <div>
        <strong style="font-size:0.84rem; color:var(--boa-navy);">Décision & Statut du dossier</strong>
        <div style="display:flex; gap:0.5rem; margin-top:0.45rem; flex-wrap:wrap;">
          <select class="status-select" style="min-height:38px; padding:0.4rem; border-radius:8px; border:1px solid var(--boa-line);">
            ${statusChoices.map((s) => `<option value="${s}" ${s === app.status ? 'selected' : ''}>${escapeHtml(APPLICATION_STATUS_META[s]?.label || s)}</option>`).join('')}
          </select>
          <button class="btn btn-primary btn-sm btn-save-status" type="button">Mettre à jour statut</button>
          <button class="btn btn-outline btn-sm btn-kyc-ok" type="button">Valider KYC</button>
          <button class="btn btn-outline btn-sm btn-req-docs" type="button">Demander pièces</button>
        </div>
        <textarea class="status-note" rows="2" placeholder="Note / motif de décision..." style="width:100%; margin-top:0.5rem; padding:0.5rem; border:1px solid var(--boa-line); border-radius:8px; font:inherit; font-size:0.84rem;"></textarea>
      </div>

      <div>
        <strong style="font-size:0.84rem; color:var(--boa-navy);">Commentaires internes & Historique</strong>
        <div style="display:flex; gap:0.5rem; margin-top:0.45rem;">
          <input class="comment-input" placeholder="Ajouter un commentaire interne..." style="flex:1; min-height:38px; padding:0.4rem 0.65rem; border:1px solid var(--boa-line); border-radius:8px;">
          <button class="btn btn-outline btn-sm btn-add-comment" type="button">Ajouter</button>
          <button class="btn btn-outline btn-sm btn-view-audit" type="button">Historique</button>
        </div>
        <div class="comments-list" style="margin-top:0.45rem; font-size:0.8rem; color:var(--boa-muted); max-height:85px; overflow:auto;">
          ${(app.comments || []).map((c) => `<div><strong>${escapeHtml(c.author?.firstName || '')} (${escapeHtml(c.author?.role || '')}) :</strong> ${escapeHtml(c.content)}</div>`).join('') || 'Aucun commentaire interne.'}
        </div>
        <pre class="audit-box contract-preview" hidden style="margin-top:0.5rem; max-height:140px;"></pre>
      </div>
    </div>
  `;

  card.querySelector('.btn-save-status').addEventListener('click', async () => {
    const status = card.querySelector('.status-select').value;
    const note = card.querySelector('.status-note').value.trim();
    try {
      await apiRequest(`/admin/applications/${encodeURIComponent(app.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note }),
      });
      showStaffNotice(`Statut du dossier ${app.reference} mis à jour : ${APPLICATION_STATUS_META[status]?.label || status}.`);
      await loadStaffApplications();
    } catch (err) { showStaffError(err.message); }
  });

  card.querySelector('.btn-kyc-ok').addEventListener('click', async () => {
    const note = card.querySelector('.status-note').value.trim() || 'Vérification KYC validée par le conseiller.';
    try {
      await apiRequest(`/admin/applications/${encodeURIComponent(app.id)}/kyc`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'VERIFIED', reviewNotes: note }),
      });
      showStaffNotice(`KYC validé pour ${app.reference}.`);
      await loadStaffApplications();
    } catch (err) { showStaffError(err.message); }
  });

  card.querySelector('.btn-req-docs').addEventListener('click', async () => {
    const note = card.querySelector('.status-note').value.trim() || 'Merci de fournir des pièces complémentaires lisibles.';
    try {
      await apiRequest(`/admin/applications/${encodeURIComponent(app.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'DOCUMENTS_TO_CORRECT', note }),
      });
      showStaffNotice(`Demande de pièces complémentaires envoyée (${app.reference}).`);
      await loadStaffApplications();
    } catch (err) { showStaffError(err.message); }
  });

  card.querySelector('.btn-add-comment').addEventListener('click', async () => {
    const content = card.querySelector('.comment-input').value.trim();
    if (!content) return;
    try {
      await apiRequest(`/admin/applications/${encodeURIComponent(app.id)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      showStaffNotice('Commentaire interne enregistré.');
      await loadStaffApplications();
    } catch (err) { showStaffError(err.message); }
  });

  card.querySelector('.btn-view-audit').addEventListener('click', async () => {
    const box = card.querySelector('.audit-box');
    try {
      const res = await apiRequest(`/admin/audit-logs?applicationId=${encodeURIComponent(app.id)}`);
      box.textContent = (res.logs || []).map((l) => `${formatDateTime(l.createdAt)} · ${l.action} · ${l.actor?.email || 'système'}`).join('\n') || 'Aucun log.';
      box.hidden = false;
    } catch (err) { showStaffError(err.message); }
  });

  return card;
}

async function loadAdminOffers() {
  const container = document.getElementById('adminOffersList');
  try {
    const res = await apiRequest('/admin/offers');
    container.innerHTML = (res.offers || []).map((offer) => `
      <form class="card" style="padding:1rem; background:#f8fbfd;" onsubmit="saveAdminOffer(event, '${escapeHtml(offer.code)}')">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
          <strong style="color:var(--boa-navy);">${escapeHtml(offer.code)}</strong>
          <label class="checkbox-row"><input name="active" type="checkbox" ${offer.active ? 'checked' : ''}><span>Offre active</span></label>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>Nom</label><input name="name" value="${escapeHtml(offer.name)}"></div>
          <div class="form-group"><label>Frais ouverture (DH)</label><input name="openingFeeMad" type="number" min="0" value="${offer.openingFeeMad}"></div>
          <div class="form-group"><label>Tenue mensuelle (DH)</label><input name="monthlyFeeMad" type="number" min="0" value="${offer.monthlyFeeMad}"></div>
          <div class="form-group full"><label>Description</label><input name="description" value="${escapeHtml(offer.description)}"></div>
          <div class="form-group full"><label>Public cible</label><input name="targetAudience" value="${escapeHtml(offer.targetAudience)}"></div>
        </div>
        <div style="display:flex; justify-content:flex-end; margin-top:0.75rem;">
          <button class="btn btn-primary btn-sm" type="submit">Enregistrer ${escapeHtml(offer.code)}</button>
        </div>
      </form>
    `).join('');
  } catch (err) { showStaffError(err.message); }
}

async function saveAdminOffer(event, code) {
  event.preventDefault();
  const f = event.currentTarget;
  try {
    await apiRequest(`/admin/offers/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: f.elements.name.value.trim(),
        description: f.elements.description.value.trim(),
        openingFeeMad: Number(f.elements.openingFeeMad.value),
        monthlyFeeMad: Number(f.elements.monthlyFeeMad.value),
        targetAudience: f.elements.targetAudience.value.trim(),
        active: f.elements.active.checked,
      }),
    });
    showStaffNotice(`Offre ${code} mise à jour.`);
  } catch (err) { showStaffError(err.message); }
}

async function loadGlobalAudit() {
  try {
    const res = await apiRequest('/admin/audit-logs');
    const list = document.getElementById('globalAuditList');
    list.innerHTML = (res.logs || []).map((l) => `
      <div style="padding:0.55rem 0.75rem; border:1px solid var(--boa-line); border-radius:8px; background:#fff;">
        <strong>${escapeHtml(l.action)}</strong> · ${formatDateTime(l.createdAt)} ·
        <span>${escapeHtml(l.actor?.email || 'système')} (${escapeHtml(l.actor?.role || '—')})</span> ·
        <span>Dossier : ${escapeHtml(l.application?.reference || '—')}</span>
      </div>
    `).join('') || 'Aucun événement.';
  } catch (err) { showStaffError(err.message); }
}

document.getElementById('btnSearchDossiers').addEventListener('click', loadStaffApplications);
document.getElementById('btnRefreshAudit').addEventListener('click', loadGlobalAudit);
document.getElementById('staffLogout').addEventListener('click', async () => {
  try { await apiRequest('/auth/logout', { method: 'POST' }); } finally { window.location.href = 'login.html'; }
});

initStaffPortal();
