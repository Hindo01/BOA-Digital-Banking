const authForm = document.querySelector('#authForm');
const authError = document.querySelector('#authError');
const authSuccess = document.querySelector('#authSuccess');
const authMode = document.querySelector('#authMode');
const nameFields = document.querySelector('#nameFields');
const registerExtra = document.querySelector('#registerExtra');
const authCard = authForm.closest('.auth-card');
const resetPanel = document.querySelector('#resetPanel');
let isRegister = false;
let resetTokenReady = false;

const urlParams = new URLSearchParams(window.location.search);
const nextTarget = urlParams.get('next');

function getPostAuthRedirect() {
  if (nextTarget && !/^https?:/i.test(nextTarget) && !nextTarget.startsWith('//')) {
    return nextTarget;
  }
  return 'home.html';
}

document.querySelectorAll('.pwd-toggle').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.target);
    if (!input) return;
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(isHidden));
  });
});

function setAuthMode(register) {
  isRegister = register;
  nameFields.hidden = !register;
  registerExtra.hidden = !register;
  document.querySelector('#emailHint').hidden = !register;
  document.querySelector('#password').minLength = register ? 12 : 1;
  document.querySelector('#password').autocomplete = register ? 'new-password' : 'current-password';
  nameFields.querySelectorAll('input').forEach((input) => { input.required = register; });
  document.querySelector('#passwordConfirmation').required = register;
  document.querySelector('#termsAccepted').required = register;
  document.querySelector('#authTitle').textContent = register ? 'Créer un compte' : 'Se connecter';
  document.querySelector('#authSubtitle').textContent = register
    ? 'Créez votre espace personnel pour démarrer votre demande d’ouverture de compte en ligne.'
    : 'Accédez à votre espace bancaire avec votre adresse e-mail et votre mot de passe.';
  document.querySelector('#submitAuth').textContent = register ? 'Créer mon compte' : 'Se connecter';
  authMode.textContent = register ? 'Déjà inscrit ?' : 'Nouveau client ?';
  document.querySelector('#toggleMode').textContent = register ? 'Se connecter' : 'Créer un compte';
  authError.hidden = true;
  document.querySelector('#accountRecoveryActions').hidden = true;
}

setAuthMode(urlParams.get('mode') === 'register');

function openResetPanel(token = '') {
  document.querySelector('#resetEmail').value = authForm.elements.email.value.trim();
  document.querySelector('#resetStatus').hidden = true;
  document.querySelector('#resetError').hidden = true;
  document.querySelector('#resetToken').value = token;
  document.querySelector('#developmentTokenBlock').hidden = true;
  resetTokenReady = Boolean(token);
  document.querySelector('#completeReset').disabled = !resetTokenReady;
  authCard.hidden = true;
  document.querySelector('#accountRecoveryActions').hidden = true;
  resetPanel.hidden = false;
}

document.querySelector('#toggleMode').addEventListener('click', (event) => {
  event.preventDefault();
  setAuthMode(!isRegister);
});

document.querySelector('#duplicateLogin').addEventListener('click', (event) => {
  event.preventDefault();
  setAuthMode(false);
});

document.querySelector('#duplicateReset').addEventListener('click', (event) => {
  event.preventDefault();
  openResetPanel();
});

authForm.addEventListener('input', () => {
  document.querySelector('#accountRecoveryActions').hidden = true;
  if (!authError.hidden) authError.hidden = true;
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = document.querySelector('#submitAuth');
  submit.disabled = true;
  authError.hidden = true;
  authSuccess.hidden = true;

  const form = new FormData(authForm);
  const payload = {
    email: String(form.get('email') || '').trim(),
    password: String(form.get('password') || ''),
  };
  if (isRegister) {
    Object.assign(payload, {
      firstName: String(form.get('firstName') || '').trim(),
      lastName: String(form.get('lastName') || '').trim(),
      passwordConfirmation: String(form.get('passwordConfirmation') || ''),
      termsAccepted: form.get('termsAccepted') === 'on',
    });
  }

  try {
    await prepareCsrf();
    await apiRequest(`/auth/${isRegister ? 'register' : 'login'}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    window.location.href = getPostAuthRedirect();
  } catch (error) {
    if (isRegister && ['ACCOUNT_EXISTS', 'PHONE_EXISTS'].includes(error.code)) {
      authError.textContent = error.message;
      authError.hidden = false;
      document.querySelector('#accountRecoveryActions').hidden = false;
      return;
    }
    authError.textContent = error.message;
    authError.hidden = false;
  } finally {
    submit.disabled = false;
  }
});

document.querySelector('#forgotPassword').addEventListener('click', (event) => {
  event.preventDefault();
  openResetPanel();
});

document.querySelector('#backToLogin').addEventListener('click', (event) => {
  event.preventDefault();
  resetPanel.hidden = true;
  authCard.hidden = false;
  setAuthMode(false);
});

document.querySelector('#requestReset').addEventListener('click', async () => {
  const error = document.querySelector('#resetError');
  const status = document.querySelector('#resetStatus');
  const button = document.querySelector('#requestReset');
  button.disabled = true;
  error.hidden = true;
  status.hidden = true;
  document.querySelector('#developmentTokenBlock').hidden = true;
  document.querySelector('#resetToken').value = '';
  resetTokenReady = false;
  document.querySelector('#completeReset').disabled = true;
  try {
    await prepareCsrf();
    const result = await apiRequest('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: document.querySelector('#resetEmail').value.trim() }),
    });
    status.textContent = result.message;
    status.hidden = false;
    if (result.developmentToken) {
      document.querySelector('#developmentToken').value = result.developmentToken;
      document.querySelector('#resetToken').value = result.developmentToken;
      document.querySelector('#developmentTokenBlock').hidden = false;
      resetTokenReady = true;
      document.querySelector('#completeReset').disabled = false;
    }
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#completeReset').addEventListener('click', async () => {
  const error = document.querySelector('#resetError');
  error.hidden = true;
  const token = document.querySelector('#developmentTokenBlock').hidden
    ? document.querySelector('#resetToken').value
    : document.querySelector('#developmentToken').value.trim();
  if (!resetTokenReady || !token) {
    error.textContent = 'Ouvrez le lien reçu par e-mail ou demandez un jeton de récupération local.';
    error.hidden = false;
    return;
  }
  const button = document.querySelector('#completeReset');
  button.disabled = true;
  try {
    await prepareCsrf();
    await apiRequest('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password: document.querySelector('#resetPassword').value }),
    });
    resetPanel.hidden = true;
    authCard.hidden = false;
    setAuthMode(false);
    authForm.elements.email.value = document.querySelector('#resetEmail').value;
    document.querySelector('#password').value = '';
    authSuccess.textContent = 'Mot de passe modifié avec succès. Connectez-vous avec votre nouveau mot de passe.';
    authSuccess.hidden = false;
    resetTokenReady = false;
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
    button.disabled = false;
  }
});

async function handleInitialUrlTokens() {
  const linkToken = urlParams.get('resetToken');
  const verifyEmailToken = urlParams.get('verifyEmailToken');
  if (linkToken) {
    openResetPanel(linkToken);
    window.history.replaceState({}, document.title, window.location.pathname);
    return;
  }
  if (verifyEmailToken) {
    try {
      await prepareCsrf();
      const res = await apiRequest('/auth/verify-email/confirm', {
        method: 'POST',
        body: JSON.stringify({ token: verifyEmailToken }),
      });
      authSuccess.textContent = res.message || 'Votre adresse e-mail est maintenant confirmée.';
      authSuccess.hidden = false;
    } catch (err) {
      authError.textContent = err.message;
      authError.hidden = false;
    }
    window.history.replaceState({}, document.title, window.location.pathname);
    return;
  }

  apiRequest('/auth/me').then(() => { window.location.href = getPostAuthRedirect(); }).catch(() => {});
}

handleInitialUrlTokens();
