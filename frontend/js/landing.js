async function initLanding() {
  // Check auth state silently without redirecting public visitors
  try {
    const profile = await apiRequest('/auth/me');
    if (profile?.user) {
      const loginBtn = document.getElementById('navLoginBtn');
      const openBtn = document.getElementById('navOpenBtn');
      const heroLoginBtn = document.getElementById('heroLoginBtn');
      const heroOpenBtn = document.getElementById('heroOpenBtn');
      if (loginBtn) {
        loginBtn.textContent = 'Mon espace';
        loginBtn.href = 'pages/dashboard.html';
      }
      if (heroLoginBtn) {
        heroLoginBtn.textContent = 'Suivre mes dossiers';
        heroLoginBtn.href = 'pages/dashboard.html';
      }
      if (openBtn) openBtn.textContent = 'Nouvelle demande';
      if (heroOpenBtn) heroOpenBtn.textContent = 'Ouvrir un compte';
    }
  } catch {
    // Public visitor: keep default login / open-account buttons
  }

  const offersGrid = document.getElementById('offersGrid');
  try {
    const data = await apiRequest('/offers');
    const offers = data.offers || [];
    const cards = data.cards || [];
    if (!offers.length) {
      offersGrid.innerHTML = '<div class="card">Aucune offre disponible pour le moment.</div>';
      return;
    }

    offersGrid.innerHTML = offers.map((offer) => {
      const eligibleCards = cards.filter((c) => (offer.allowedCardCodes || []).includes(c.code));
      const cardNames = eligibleCards.length
        ? eligibleCards.map((c) => `${escapeHtml(c.name)} (${formatMad(c.priceMad)}/an)`).join(', ')
        : 'Selon profil';
      const services = (offer.services || []).slice(0, 3);
      const benefits = (offer.benefits || []).slice(0, 3);

      return `
        <article class="offer-card ${offer.popular ? 'selected' : ''}">
          <div>
            ${offer.popular ? '<span class="badge badge-warn" style="margin-bottom:0.6rem;">Offre recommandée</span>' : ''}
            <h3>${escapeHtml(offer.name)}</h3>
            <p style="margin:0; font-size:0.86rem; color:var(--boa-muted); line-height:1.45;">${escapeHtml(offer.targetAudience || offer.description)}</p>
            <div class="offer-meta">
              <div class="offer-meta-row"><span>Frais d’ouverture</span><strong>${Number(offer.openingFeeMad) === 0 ? 'Gratuit' : formatMad(offer.openingFeeMad)}</strong></div>
              <div class="offer-meta-row"><span>Tenue de compte</span><strong>${Number(offer.monthlyFeeMad) === 0 ? 'Gratuit' : `${formatMad(offer.monthlyFeeMad)} / mois`}</strong></div>
              <div class="offer-meta-row"><span>1er versement min.</span><strong>${formatMad(offer.minInitialDepositMad)}</strong></div>
            </div>
            <p style="margin:0 0 0.5rem; font-size:0.8rem; color:var(--boa-navy);"><strong>Conditions :</strong> ${escapeHtml(offer.conditions?.residency || 'Majeur (18+)')}</p>
            <p style="margin:0 0 0.7rem; font-size:0.8rem; color:var(--boa-muted);"><strong>Cartes :</strong> ${cardNames}</p>
            <ul class="offer-list">
              ${services.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
              ${benefits.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
            </ul>
          </div>
          <a class="btn ${offer.popular ? 'btn-accent' : 'btn-primary'}" style="width:100%;" href="pages/open-account.html?offer=${encodeURIComponent(offer.code)}">
            Choisir cette offre
          </a>
        </article>
      `;
    }).join('');
  } catch (error) {
    offersGrid.innerHTML = `<div class="alert alert-error">${escapeHtml(error.message)}</div>`;
  }
}

initLanding();
