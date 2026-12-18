let currentApplications = [];
let selectedAppId = null;

function showDashboardError(msg) {
  document.getElementById('dashboardMessageText').textContent = msg;
  document.getElementById('dashboardMessage').hidden = false;
}

async function loadDashboard() {
  try {
    const me = await requireAuthenticatedClient('requests');
    if (!me) return;

    const [appsData, notifData] = await Promise.all([
      apiRequest('/applications'),
      apiRequest('/notifications'),
    ]);

    currentApplications = appsData.applications || [];
    renderNotifications(notifData.notifications || []);
    renderApplicationsList();

    if (currentApplications.length) {
      await selectApplication(currentApplications[0].id);
    }
  } catch (error) {
    showDashboardError(error.message);
  }
}

function renderApplicationsList() {
  const listEl = document.getElementById('applicationsList');
  document.getElementById('applicationCount').textContent =
    `${currentApplications.length} ${currentApplications.length === 1 ? 'demande' : 'demandes'}`;

  if (!currentApplications.length) {
    listEl.innerHTML = '<div class="alert alert-info">Aucune demande enregistrée pour le moment. Cliquez sur « Ouvrir un compte » pour démarrer votre dossier.</div>';
    document.getElementById('applicationDetailCard').hidden = true;
    return;
  }

  listEl.innerHTML = currentApplications.map((app) => {
    const meta = APPLICATION_STATUS_META[app.status] || { label: app.status, pct: 30, badge: 'badge-info' };
    const isSelected = app.id === selectedAppId;
    const isSigned = app.contracts?.some((c) => Boolean(c.signature));
    return `
      <article class="offer-card ${isSelected ? 'selected' : ''}" style="padding:1rem 1.15rem; cursor:pointer;" onclick="selectApplication('${escapeHtml(app.id)}')">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem; flex-wrap:wrap;">
          <div>
            <div style="font-size:0.76rem; font-weight:800; color:var(--boa-teal);">${escapeHtml(app.reference)}</div>
            <h3 style="margin:0.2rem 0; font-size:1.05rem;">${escapeHtml(app.accountType?.name || 'Offre')}</h3>
            <div style="font-size:0.82rem; color:var(--boa-muted);">
              Soumise le : ${app.submittedAt ? formatDateTime(app.submittedAt) : 'Non encore soumise'} ·
              Mise à jour : ${formatDateTime(app.updatedAt)} ·
              Contrat : ${isSigned ? 'Signé ✓' : 'Non signé'}
            </div>
          </div>
          <span class="badge ${meta.badge}">${escapeHtml(meta.label)}</span>
        </div>
        <div style="margin-top:0.8rem;">
          <div style="display:flex; justify-content:space-between; font-size:0.76rem; color:var(--boa-muted); margin-bottom:0.3rem;">
            <span>Progression du dossier</span>
            <strong>${meta.pct}%</strong>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${meta.pct}%"></div></div>
        </div>
      </article>
    `;
  }).join('');
}

async function selectApplication(appId) {
  selectedAppId = appId;
  renderApplicationsList();
  const detailCard = document.getElementById('applicationDetailCard');
  const container = document.getElementById('applicationDetailContent');
  detailCard.hidden = false;
  container.innerHTML = 'Chargement du détail…';

  try {
    const data = await apiRequest(`/applications/${encodeURIComponent(appId)}`);
    const app = data.application;
    const meta = APPLICATION_STATUS_META[app.status] || { label: app.status, pct: 30, badge: 'badge-info' };
    const p = app.personalInformation || {};
    const pro = app.professionalInformation || {};
    const contract = app.contracts?.find((c) => Boolean(c.signature)) || app.contracts?.[0];
    const sig = contract?.signature;
    const isEditable = ['DRAFT', 'IN_PROGRESS', 'DOCUMENTS_TO_CORRECT', 'PENDING_SIGNATURE'].includes(app.status);

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap; margin-bottom:1rem;">
        <div>
          <span class="badge ${meta.badge}">${escapeHtml(meta.label)}</span>
          <h2 style="margin:0.4rem 0 0; color:var(--boa-navy);">Demande ${escapeHtml(app.reference)}</h2>
        </div>
        ${isEditable ? `<a class="btn btn-accent btn-sm" href="open-account.html?appId=${encodeURIComponent(app.id)}">Reprendre / Compléter</a>` : ''}
      </div>

      <div class="grid-2" style="margin-bottom:1rem;">
        <div class="card" style="padding:1rem; background:#f9fbfd;">
          <h4 style="margin:0 0 0.5rem; color:var(--boa-navy);">Résumé de la demande</h4>
          <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Numéro :</strong> ${escapeHtml(app.reference)}</p>
          <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Type de compte :</strong> ${escapeHtml(app.accountType?.name || '—')}</p>
          <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Carte choisie :</strong> ${escapeHtml(app.bankCard?.name || 'Aucune')}</p>
          <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Date de soumission :</strong> ${app.submittedAt ? formatDateTime(app.submittedAt) : 'Brouillon non soumis'}</p>
          <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Dernière mise à jour :</strong> ${formatDateTime(app.updatedAt)}</p>
          <p style="margin:0.25rem 0; font-size:0.86rem;"><strong>Profession :</strong> ${escapeHtml(pro.occupation || '—')} · ${escapeHtml(p.city || '—')}</p>
        </div>

        <div class="card" style="padding:1rem; background:#f9fbfd;">
          <h4 style="margin:0 0 0.5rem; color:var(--boa-navy);">Contrat & Signature électronique</h4>
          <p style="margin:0.25rem 0; font-size:0.86rem;">
            <strong>Contrat signé :</strong> ${sig ? `Oui, le ${formatDateTime(sig.signedAt)}` : 'Non signé'}
          </p>
          ${sig ? `<p style="margin:0.25rem 0; font-size:0.82rem; color:var(--boa-muted);">Empreinte SHA-256 : ${escapeHtml(sig.auditHash.slice(0, 22))}…</p>` : ''}
          ${contract ? `
            <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.6rem;">
              <a class="btn btn-primary btn-sm" href="${API_BASE}/applications/${encodeURIComponent(app.id)}/contract/${encodeURIComponent(contract.id)}/pdf" target="_blank" rel="noopener">Télécharger le PDF${sig ? ' signé' : ''}</a>
              <a class="btn btn-outline btn-sm" href="${API_BASE}/applications/${encodeURIComponent(app.id)}/contract/${encodeURIComponent(contract.id)}/pdf?inline=1" target="_blank" rel="noopener">Aperçu PDF</a>
            </div>
          ` : '<p style="font-size:0.84rem; color:var(--boa-muted);">Contrat non encore généré.</p>'}
          <p style="margin:0.75rem 0 0; font-size:0.82rem; color:var(--boa-muted);">
            Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.
          </p>
        </div>
      </div>

      <div class="grid-2">
        <div class="card" style="padding:1rem;">
          <h4 style="margin:0 0 0.5rem; color:var(--boa-navy);">Documents envoyés (${app.documents?.length || 0})</h4>
          ${app.documents?.length ? `
            <ul style="margin:0; padding-left:1.1rem; font-size:0.85rem; display:grid; gap:0.35rem;">
              ${app.documents.map((doc) => `
                <li>
                  <strong>${escapeHtml(DOCUMENT_TYPE_LABELS[doc.type] || doc.type)}</strong> — ${escapeHtml(doc.originalName)}
                  <a href="${API_BASE}/applications/${encodeURIComponent(app.id)}/documents/${encodeURIComponent(doc.id)}" target="_blank" rel="noopener">Télécharger</a>
                </li>
              `).join('')}
            </ul>
          ` : '<p style="font-size:0.85rem; color:var(--boa-muted); margin:0;">Aucun document envoyé.</p>'}
        </div>

        <div class="card" style="padding:1rem;">
          <h4 style="margin:0 0 0.5rem; color:var(--boa-navy);">Historique du dossier</h4>
          ${app.auditLogs?.length ? `
            <ul style="margin:0; padding-left:1.1rem; font-size:0.82rem; display:grid; gap:0.3rem; max-height:190px; overflow:auto;">
              ${app.auditLogs.map((log) => `
                <li><strong>${escapeHtml(log.action)}</strong> · <span style="color:var(--boa-muted);">${formatDateTime(log.createdAt)}</span></li>
              `).join('')}
            </ul>
          ` : '<p style="font-size:0.85rem; color:var(--boa-muted); margin:0;">Aucune opération enregistrée.</p>'}
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function renderNotifications(notifications) {
  const list = document.getElementById('notificationsList');
  const filtered = notifications.filter((n) => !/virement|versement/i.test(n.title));
  const unreadCount = filtered.filter((n) => !n.readAt).length;
  document.getElementById('notifBadge').textContent = String(unreadCount);

  if (!filtered.length) {
    list.innerHTML = '<p style="color:var(--boa-muted); margin:0;">Aucune notification pour le moment.</p>';
    return;
  }

  list.innerHTML = filtered.map((n) => `
    <div style="padding:0.7rem; border-radius:10px; border:1px solid var(--boa-line); background:${n.readAt ? '#fff' : '#f2f9fa'};">
      <div style="display:flex; justify-content:space-between; gap:0.4rem;">
        <strong style="color:var(--boa-navy);">${escapeHtml(n.title)}</strong>
        ${!n.readAt ? `<button class="btn btn-outline btn-sm" style="min-height:24px; padding:0.1rem 0.45rem; font-size:0.72rem;" type="button" onclick="markNotificationRead('${escapeHtml(n.id)}')">Lu</button>` : ''}
      </div>
      <p style="margin:0.35rem 0; color:var(--boa-ink); line-height:1.4;">${escapeHtml(n.message)}</p>
      <small style="color:var(--boa-muted);">${formatDateTime(n.createdAt)}</small>
    </div>
  `).join('');
}

async function markNotificationRead(id) {
  await apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
  const notifData = await apiRequest('/notifications');
  renderNotifications(notifData.notifications || []);
}

document.getElementById('markAllReadBtn').addEventListener('click', async () => {
  await apiRequest('/notifications/read-all', { method: 'POST' });
  const notifData = await apiRequest('/notifications');
  renderNotifications(notifData.notifications || []);
});

loadDashboard();
