async function initDocumentsPage() {
  try {
    const me = await requireAuthenticatedClient('documents');
    if (!me) return;
  } catch (err) {
    document.getElementById('docsErrorText').textContent = err.message;
    document.getElementById('docsError').hidden = false;
    return;
  }

  const container = document.getElementById('docsContainer');
  try {
    const data = await apiRequest('/applications');
    const apps = data.applications || [];
    if (!apps.length) {
      container.innerHTML = '<div class="card">Aucun document enregistré pour le moment. <a href="open-account.html?new=1">Démarrer une demande</a>.</div>';
      return;
    }

    container.innerHTML = apps.map((app) => {
      const docs = (app.documents || []).filter((d) => d.type !== 'TRANSFER_PROOF');
      const contracts = app.contracts || [];
      return `
        <article class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.85rem;">
            <div>
              <span class="badge badge-info">${escapeHtml(app.reference)}</span>
              <h2 style="margin:0.35rem 0 0; color:var(--boa-navy); font-size:1.15rem;">${escapeHtml(app.accountType?.name || 'Compte')}</h2>
            </div>
            <a class="btn btn-outline btn-sm" href="dashboard.html">Voir la demande</a>
          </div>

          <h4 style="margin:0 0 0.5rem; color:var(--boa-navy);">Pièces justificatives (${docs.length})</h4>
          ${docs.length ? `
            <div style="display:grid; gap:0.45rem; margin-bottom:1rem;">
              ${docs.map((doc) => `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; padding:0.6rem 0.85rem; border:1px solid var(--boa-line); border-radius:10px; font-size:0.86rem; flex-wrap:wrap;">
                  <div><strong>${escapeHtml(DOCUMENT_TYPE_LABELS[doc.type] || doc.type)}</strong> · ${escapeHtml(doc.originalName)} (${Math.round(doc.byteSize / 1024)} Ko)</div>
                  <div style="display:flex; gap:0.5rem;">
                    <a class="btn btn-outline btn-sm" href="${API_BASE}/applications/${encodeURIComponent(app.id)}/documents/${encodeURIComponent(doc.id)}?inline=1" target="_blank" rel="noopener">Aperçu</a>
                    <a class="btn btn-primary btn-sm" href="${API_BASE}/applications/${encodeURIComponent(app.id)}/documents/${encodeURIComponent(doc.id)}" target="_blank" rel="noopener">Télécharger</a>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : '<p style="font-size:0.85rem; color:var(--boa-muted);">Aucun justificatif déposé.</p>'}

          <h4 style="margin:0 0 0.5rem; color:var(--boa-navy);">Contrats PDF (${contracts.length})</h4>
          ${contracts.length ? `
            <div style="display:grid; gap:0.45rem;">
              ${contracts.map((c) => `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; padding:0.6rem 0.85rem; border:1px solid var(--boa-line); border-radius:10px; font-size:0.86rem; flex-wrap:wrap;">
                  <div>
                    <strong>Contrat ${escapeHtml(c.version)}</strong> ·
                    ${c.signature ? `<span class="badge badge-success">Signé le ${formatDateTime(c.signature.signedAt)}</span>` : '<span class="badge badge-warn">Non signé</span>'}
                  </div>
                  <div style="display:flex; gap:0.5rem;">
                    <a class="btn btn-outline btn-sm" href="${API_BASE}/applications/${encodeURIComponent(app.id)}/contract/${encodeURIComponent(c.id)}/pdf?inline=1" target="_blank" rel="noopener">Aperçu PDF</a>
                    <a class="btn btn-primary btn-sm" href="${API_BASE}/applications/${encodeURIComponent(app.id)}/contract/${encodeURIComponent(c.id)}/pdf" target="_blank" rel="noopener">Télécharger PDF</a>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : '<p style="font-size:0.85rem; color:var(--boa-muted);">Aucun contrat généré.</p>'}
        </article>
      `;
    }).join('');
  } catch (err) {
    document.getElementById('docsErrorText').textContent = err.message;
    document.getElementById('docsError').hidden = false;
  }
}

initDocumentsPage();
