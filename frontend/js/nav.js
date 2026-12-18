function renderClientNavbar(activeKey, user = null) {
  const header = document.getElementById('clientNavbar');
  if (!header) return;

  const links = [
    { key: 'home', label: 'Accueil', href: 'home.html' },
    { key: 'offers', label: 'Offres bancaires', href: 'offers.html' },
    { key: 'open', label: 'Ouvrir un compte', href: 'open-account.html?new=1' },
    { key: 'requests', label: 'Mes demandes', href: 'dashboard.html' },
    { key: 'documents', label: 'Mes documents', href: 'documents.html' },
    { key: 'profile', label: 'Mon profil', href: 'profile.html' },
    { key: 'assistance', label: 'Assistance', href: 'assistance.html' },
  ];

  const isStaff = user && ['ADMIN', 'ADVISOR'].includes(user.role);

  header.className = 'boa-header';
  header.innerHTML = `
    <div class="boa-header-inner">
      <a class="boa-brand" href="home.html" aria-label="BANK OF AFRICA — Accueil">
        <img class="boa-official-logo" src="../assets/logo-bank-of-africa.png" alt="BANK OF AFRICA — BMCE Group">
      </a>
      <nav class="boa-nav" aria-label="Navigation client">
        ${links.map((item) => `
          <a class="boa-nav-link ${item.key === activeKey ? 'active' : ''}" href="${item.href}">${item.label}</a>
        `).join('')}
        ${isStaff ? '<a class="btn btn-outline btn-sm" href="advisor.html">Espace Admin</a>' : ''}
        <button id="globalLogoutBtn" class="btn btn-outline btn-sm" type="button">Déconnexion</button>
      </nav>
    </div>
  `;

  document.getElementById('globalLogoutBtn')?.addEventListener('click', async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      window.location.replace('login.html');
    }
  });
}

async function requireAuthenticatedClient(activeKey) {
  try {
    const me = await apiRequest('/auth/me');
    renderClientNavbar(activeKey, me.user);
    return me;
  } catch (err) {
    if (err.status === 401) {
      const current = `${window.location.pathname.split('/').pop()}${window.location.search}`;
      window.location.replace(`login.html?next=${encodeURIComponent(current)}`);
      return null;
    }
    renderClientNavbar(activeKey, null);
    throw err;
  }
}
