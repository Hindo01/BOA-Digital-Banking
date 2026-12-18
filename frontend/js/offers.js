async function initOffersCatalog() {
  try {
    const me = await requireAuthenticatedClient('offers');
    if (!me) return;
  } catch (err) {
    document.getElementById('offersCatalogErrorText').textContent = err.message;
    document.getElementById('offersCatalogError').hidden = false;
    return;
  }

  const grid = document.getElementById('offersCatalogGrid');
  try {
    const data = await apiRequest('/offers');
    const offers = data.offers || [];
    const cards = data.cards || [];

    if (!offers.length) {
      grid.innerHTML = '<div class="card">Aucune offre bancaire disponible actuellement.</div>';
      return;
    }

    grid.innerHTML = offers.map((offer) => {
      const associatedCards = cards.filter((c) => (offer.allowedCardCodes || []).includes(c.code));
      const cond = offer.conditions || {};
      const requiredDocs = Array.isArray(cond.requiredDocuments) ? cond.requiredDocuments : [];

      return `
        <article class="offer-card" style="cursor:default;">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem;">
              <div>
                ${offer.popular ? '<span class="badge badge-warn" style="margin-bottom:0.45rem;">Offre populaire</span>' : ''}
                <h2 style="margin:0; color:var(--boa-navy); font-size:1.25rem;">${escapeHtml(offer.name)}</h2>
              </div>
              <span class="badge badge-info">${escapeHtml(offer.code)}</span>
            </div>

            <p style="margin:0.65rem 0; color:var(--boa-muted); font-size:0.9rem; line-height:1.5;">
              ${escapeHtml(offer.description)}
            </p>

            <div class="offer-meta">
              <div class="offer-meta-row"><span>Public & Conditions d’ouverture</span><strong>${escapeHtml(cond.residency || offer.targetAudience || 'Majeur (18+)')}</strong></div>
              <div class="offer-meta-row"><span>Frais d’ouverture</span><strong>${Number(offer.openingFeeMad) === 0 ? 'Gratuit' : formatMad(offer.openingFeeMad)}</strong></div>
              <div class="offer-meta-row"><span>Frais de tenue mensuelle</span><strong>${Number(offer.monthlyFeeMad) === 0 ? 'Gratuit' : `${formatMad(offer.monthlyFeeMad)} / mois`}</strong></div>
            </div>

            <div style="margin:0.85rem 0;">
              <strong style="font-size:0.84rem; color:var(--boa-navy);">Services inclus</strong>
              <ul class="offer-list" style="margin:0.4rem 0 0;">
                ${(offer.services || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
              </ul>
            </div>

            <div style="margin:0.85rem 0;">
              <strong style="font-size:0.84rem; color:var(--boa-navy);">Cartes bancaires associées</strong>
              <ul style="margin:0.4rem 0 0; padding-left:1.1rem; font-size:0.84rem; color:var(--boa-ink); display:grid; gap:0.25rem;">
                ${associatedCards.length
                  ? associatedCards.map((c) => `<li><strong>${escapeHtml(c.name)}</strong> — ${formatMad(c.priceMad)} / an · ${escapeHtml(c.description)}</li>`).join('')
                  : '<li>Selon éligibilité du dossier</li>'}
              </ul>
            </div>

            <div style="margin:0.85rem 0;">
              <strong style="font-size:0.84rem; color:var(--boa-navy);">Avantages</strong>
              <ul class="offer-list" style="margin:0.4rem 0 0;">
                ${(offer.benefits || []).map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
              </ul>
            </div>

            <div style="background:#f8fbfd; border:1px solid var(--boa-line); border-radius:10px; padding:0.75rem 0.9rem; font-size:0.82rem; color:var(--boa-muted); line-height:1.5;">
              <strong style="color:var(--boa-navy);">Conditions particulières :</strong>
              Âge minimum ${cond.minAge || 18} ans${cond.maxAge ? ` (jusqu’à ${cond.maxAge} ans)` : ''}.
              ${requiredDocs.length ? `Pièces requises : ${escapeHtml(requiredDocs.join(', '))}.` : ''}
              ${escapeHtml(cond.initialDepositNote || 'Une fois votre demande validée et votre compte ouvert, vous pourrez l’alimenter directement dans une agence BANK OF AFRICA.')}
            </div>
          </div>
        </article>
      `;
    }).join('');
  } catch (err) {
    document.getElementById('offersCatalogErrorText').textContent = err.message;
    document.getElementById('offersCatalogError').hidden = false;
  }
}

initOffersCatalog();
