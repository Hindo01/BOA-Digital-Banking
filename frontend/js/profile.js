async function initProfilePage() {
  try {
    const me = await requireAuthenticatedClient('profile');
    if (!me) return;
  } catch (err) {
    document.getElementById('profileErrorText').textContent = err.message;
    document.getElementById('profileError').hidden = false;
    return;
  }

  try {
    const res = await apiRequest('/auth/profile');
    const p = res.profile;
    document.getElementById('profFirstName').value = p.firstName || '';
    document.getElementById('profLastName').value = p.lastName || '';
    document.getElementById('profPhone').value = p.phone || '';
    document.getElementById('profEmail').value = p.email || '';

    if (p.emailVerifiedAt) {
      document.getElementById('emailStatusText').textContent = `Vérifiée le ${formatDateTime(p.emailVerifiedAt)}`;
      document.getElementById('verifyEmailBlock').hidden = true;
    } else {
      document.getElementById('emailStatusText').textContent = 'Non vérifiée (optionnel)';
      document.getElementById('verifyEmailBlock').hidden = false;
    }

    if (p.latestPersonal) {
      const lp = p.latestPersonal;
      document.getElementById('latestPersonalSummary').innerHTML = `
        <div><strong>Naissance :</strong> ${lp.dateOfBirth ? String(lp.dateOfBirth).slice(0, 10) : '—'} à ${escapeHtml(lp.placeOfBirth || '—')}</div>
        <div><strong>Nationalité :</strong> ${escapeHtml(lp.nationality || '—')}</div>
        <div><strong>Adresse :</strong> ${escapeHtml(lp.address || '—')}, ${escapeHtml(lp.city || '—')} (${escapeHtml(lp.country || '—')})</div>
      `;
    }
  } catch (err) {
    document.getElementById('profileErrorText').textContent = err.message;
    document.getElementById('profileError').hidden = false;
  }
}

document.getElementById('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  document.getElementById('profileError').hidden = true;
  document.getElementById('profileSuccess').hidden = true;
  try {
    await apiRequest('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        firstName: document.getElementById('profFirstName').value.trim(),
        lastName: document.getElementById('profLastName').value.trim(),
        phone: document.getElementById('profPhone').value.trim(),
      }),
    });
    document.getElementById('profileSuccessText').textContent = 'Profil mis à jour avec succès.';
    document.getElementById('profileSuccess').hidden = false;
  } catch (err) {
    document.getElementById('profileErrorText').textContent = err.message;
    document.getElementById('profileError').hidden = false;
  }
});

document.getElementById('btnRequestVerifyEmail').addEventListener('click', async () => {
  try {
    const res = await apiRequest('/auth/verify-email/request', { method: 'POST' });
    document.getElementById('profileSuccessText').textContent = res.developmentVerificationUrl
      ? `Lien de vérification (développement) : ${res.developmentVerificationUrl}`
      : res.message;
    document.getElementById('profileSuccess').hidden = false;
  } catch (err) {
    document.getElementById('profileErrorText').textContent = err.message;
    document.getElementById('profileError').hidden = false;
  }
});

initProfilePage();
