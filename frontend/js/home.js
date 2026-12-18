async function initHomePage() {
  let me;
  try {
    me = await requireAuthenticatedClient('home');
    if (!me) return;
  } catch (err) {
    document.getElementById('homeOffersPreview').innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    return;
  }

  const firstName = me.user?.firstName || '';
  document.getElementById('homeGreeting').textContent = `Bonjour ${firstName}, bienvenue dans votre espace bancaire`;

  try {
    const [appsRes, offersRes] = await Promise.all([
      apiRequest('/applications'),
      apiRequest('/offers'),
    ]);

    const apps = appsRes.applications || [];
    if (apps.length) {
      const latest = apps[0];
      const meta = APPLICATION_STATUS_META[latest.status] || { label: latest.status, pct: 30, badge: 'badge-info' };
      document.getElementById('activeAppTitle').textContent = `${latest.reference} — ${latest.accountType?.name || 'Compte'}`;
      document.getElementById('activeAppSubtitle').textContent = `Dernière mise à jour : ${formatDateTime(latest.updatedAt)}`;
      const badgeEl = document.getElementById('activeAppStatusBadge');
      badgeEl.textContent = meta.label;
      badgeEl.className = `badge ${meta.badge}`;
      document.getElementById('activeAppProgress').style.width = `${meta.pct}%`;

      const resumeBtn = document.getElementById('activeAppResumeBtn');
      const isEditable = ['DRAFT', 'IN_PROGRESS', 'DOCUMENTS_TO_CORRECT', 'PENDING_SIGNATURE'].includes(latest.status);
      resumeBtn.textContent = isEditable ? 'Reprendre ma demande' : 'Suivre ma demande';
      resumeBtn.href = isEditable ? `open-account.html?appId=${encodeURIComponent(latest.id)}` : 'dashboard.html';
      document.getElementById('activeAppSection').hidden = false;
    }

    const offers = offersRes.offers || [];
    const previewEl = document.getElementById('homeOffersPreview');
    if (!offers.length) {
      previewEl.innerHTML = '<div class="card">Aucune offre configurée.</div>';
    } else {
      previewEl.innerHTML = offers.map((offer) => `
        <article class="offer-card">
          <div>
            <h3>${escapeHtml(offer.name)}</h3>
            <p style="margin:0.3rem 0 0.8rem; font-size:0.85rem; color:var(--boa-muted); line-height:1.45;">${escapeHtml(offer.description)}</p>
            <div class="offer-meta">
              <div class="offer-meta-row"><span>Frais d’ouverture</span><strong>${Number(offer.openingFeeMad) === 0 ? 'Gratuit' : formatMad(offer.openingFeeMad)}</strong></div>
              <div class="offer-meta-row"><span>Tenue mensuelle</span><strong>${Number(offer.monthlyFeeMad) === 0 ? 'Gratuit' : `${formatMad(offer.monthlyFeeMad)} / mois`}</strong></div>
            </div>
          </div>
          <a class="btn btn-outline btn-sm" style="width:100%;" href="offers.html">Voir les conditions</a>
        </article>
      `).join('');
    }
  } catch (err) {
    document.getElementById('homeOffersPreview').innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

initHomePage();
