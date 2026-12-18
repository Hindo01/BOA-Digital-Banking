function resolveInitialApiBase() {
  if (window.BOA_API_BASE) return window.BOA_API_BASE.replace(/\/+$/, '');
  if (window.location.protocol === 'file:') return 'http://127.0.0.1:4000/api';
  if (window.location.port === '4000') return `${window.location.origin}/api`;
  const host = window.location.hostname || 'localhost';
  return `http://${host}:4000/api`;
}

let API_BASE = resolveInitialApiBase();

const APPLICATION_STATUS_META = {
  DRAFT: { label: 'Brouillon', pct: 15, badge: 'badge-info' },
  IN_PROGRESS: { label: 'Brouillon', pct: 25, badge: 'badge-info' },
  SUBMITTED: { label: 'Demande soumise', pct: 45, badge: 'badge-teal' },
  PENDING_VERIFICATION: { label: 'Vérification des informations', pct: 58, badge: 'badge-warn' },
  DOCUMENTS_TO_CORRECT: { label: 'Documents complémentaires nécessaires', pct: 48, badge: 'badge-danger' },
  PENDING_ADVISOR: { label: 'Vérification en cours', pct: 68, badge: 'badge-warn' },
  PENDING_SIGNATURE: { label: 'Signature en attente', pct: 75, badge: 'badge-warn' },
  PENDING_DEPOSIT: { label: 'Vérification en cours', pct: 80, badge: 'badge-warn' },
  UNDER_REVIEW: { label: 'Validation bancaire', pct: 86, badge: 'badge-teal' },
  APPROVED: { label: 'Demande acceptée', pct: 100, badge: 'badge-success' },
  REJECTED: { label: 'Demande refusée', pct: 100, badge: 'badge-danger' },
};

const DEPOSIT_STATUS_META = {
  PENDING_TRANSFER: { label: 'En attente de virement', badge: 'badge-warn' },
  TRANSFER_DECLARED: { label: 'Virement déclaré', badge: 'badge-teal' },
  VERIFICATION_IN_PROGRESS: { label: 'Vérification en cours', badge: 'badge-warn' },
  CONFIRMED: { label: 'Virement confirmé', badge: 'badge-success' },
  REJECTED: { label: 'Virement refusé', badge: 'badge-danger' },
};

const DOCUMENT_TYPE_LABELS = {
  ID_FRONT: 'CNI — Recto',
  ID_BACK: 'CNI — Verso',
  PASSPORT: 'Passeport',
  ADDRESS_PROOF: 'Justificatif de domicile',
  INCOME_PROOF: 'Justificatif de revenus',
  PROFESSIONAL: 'Justificatif professionnel',
  TRANSFER_PROOF: 'Justificatif de virement',
};

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function formatMad(value) {
  const num = Number(value || 0);
  return `${new Intl.NumberFormat('fr-FR').format(num)} DH`;
}

function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

function getCsrfTokenFromCookie() {
  const token = document.cookie.split('; ').find((item) => item.startsWith('boa.csrf='))?.split('=').slice(1).join('=');
  return token ? decodeURIComponent(token) : '';
}

function getAlternateApiBase(currentBase) {
  if (currentBase.includes('://localhost:')) return currentBase.replace('://localhost:', '://127.0.0.1:');
  if (currentBase.includes('://127.0.0.1:')) return currentBase.replace('://127.0.0.1:', '://localhost:');
  return null;
}

async function checkApiReachable(baseUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${baseUrl}/health`, { credentials: 'include', signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithFallback(path, fetchOptions) {
  try {
    return await fetch(`${API_BASE}${path}`, fetchOptions);
  } catch (firstErr) {
    if (firstErr instanceof TypeError) {
      const method = (fetchOptions.method || 'GET').toUpperCase();
      // Only switch between localhost/127.0.0.1 for anonymous/GET calls where cookies are not being lost silently
      const alt = getAlternateApiBase(API_BASE);
      if (alt && (method === 'GET' || path.startsWith('/auth/'))) {
        try {
          const retryRes = await fetch(`${alt}${path}`, fetchOptions);
          API_BASE = alt;
          return retryRes;
        } catch {
          // Continue to health check
        }
      }
      const reachable = await checkApiReachable(API_BASE);
      if (reachable) {
        const netErr = new Error('Échec de l’envoi vers le serveur : la connexion a été interrompue pendant le transfert. Réessayez.');
        netErr.code = 'NETWORK_INTERRUPTED';
        netErr.isServerUnavailable = false;
        throw netErr;
      }
      const downErr = new Error('Serveur indisponible : impossible de joindre le serveur API (port 4000). Vérifiez que le backend est démarré.');
      downErr.code = 'SERVER_UNAVAILABLE';
      downErr.isServerUnavailable = true;
      throw downErr;
    }
    throw firstErr;
  }
}

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const method = (options.method || 'GET').toUpperCase();
  if (!['GET', 'HEAD'].includes(method)) {
    let token = getCsrfTokenFromCookie();
    if (!token && path !== '/auth/csrf') {
      await prepareCsrf().catch(() => {});
      token = getCsrfTokenFromCookie();
    }
    if (token) headers.set('X-CSRF-Token', token);
  }

  const response = await fetchWithFallback(path, { ...options, headers, credentials: 'include' });

  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : await response.text().catch(() => '');

  if (!response.ok) {
    const err = new Error(data?.error?.message || 'La requête a échoué.');
    err.code = data?.error?.code;
    err.status = response.status;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

async function prepareCsrf() {
  return apiRequest('/auth/csrf');
}
