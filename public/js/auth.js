// public/js/auth.js — SantéConnect v3 | Vita Tech
// Registration/login gate + Super Admin rights panel.

const EMAIL_REQUIRED_ROLES = new Set(['medecin', 'labo', 'assurance', 'rh']);
let currentUser = null;

function authToken() { return localStorage.getItem('sc_token'); }
function setAuthToken(t) { t ? localStorage.setItem('sc_token', t) : localStorage.removeItem('sc_token'); }

async function apiAuthFetch(path, options = {}) {
  let r;
  try {
    r = await sessionFetch(window.API_BASE + path, options);
  } catch {
    throw new Error(t('guest_auth_unavailable'));
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const error = new Error(r.status >= 500 ? t('guest_auth_unavailable') : data.error || t('auth_err_server'));
    error.status = r.status;
    throw error;
  }
  if (!data.user && (path === '/auth/register' || path === '/auth/login' || path === '/auth/me')) {
    throw new Error(t('guest_auth_unavailable'));
  }
  return data;
}

function switchAuthTab(tab) {
  document.getElementById('tab-login-btn').classList.toggle('active', tab === 'login');
  document.getElementById('tab-register-btn').classList.toggle('active', tab === 'register');
  document.getElementById('login-form').classList.toggle('hidden', tab !== 'login');
  document.getElementById('register-form').classList.toggle('hidden', tab !== 'register');
  const recoveryForm = document.getElementById('reset-password-form');
  recoveryForm.classList.toggle('hidden', tab !== 'reset');
  if (tab !== 'reset') recoveryForm.reset();
  const inviteForm = document.getElementById('team-accept-form');
  inviteForm.classList.toggle('hidden', tab !== 'team');
  if (tab !== 'team') inviteForm.reset();
  document.getElementById('auth-status').textContent = '';
  document.getElementById('auth-error').textContent = '';
}

function showAuthOverlay() {
  document.getElementById('auth-overlay').classList.remove('hidden');
  document.getElementById('app-root').classList.add('hidden');
  document.getElementById('guest-root').classList.add('hidden');
}
function hideAuthOverlay() {
  document.getElementById('home-demo-player')?.pause();
  document.getElementById('auth-overlay').classList.add('hidden');
}

function updateEmailRequirement() {
  const role = document.querySelector('#register-form input[name="role"]:checked')?.value;
  const emailInput = document.getElementById('reg-email');
  const emailLabel = document.getElementById('reg-email-label');
  const required = EMAIL_REQUIRED_ROLES.has(role);
  emailInput.required = required;
  const form = document.getElementById('register-form');
  const specialty = form.elements.profile_specialty;
  document.getElementById('register-specialty-field').hidden = role !== 'medecin';
  specialty.required = role === 'medecin';
  for (const name of ['nom', 'prenom']) form.elements.namedItem(name).required = role === 'medecin';
  emailLabel.setAttribute('data-t', required ? 'auth_email_required' : 'auth_email_optional');
  emailLabel.textContent = t(required ? 'auth_email_required' : 'auth_email_optional');
}

async function handleRegister(e) {
  e.preventDefault();
  const form = e.target;
  const role = form.querySelector('input[name="role"]:checked')?.value;
  const payload = {
    acceptTerms: form.elements.acceptTerms.checked,
    termsVersion: form.elements.acceptTerms.value,
    username: form.username.value.trim(),
    password: form.password.value,
    role,
    email: form.email.value.trim() || undefined,
    nom: form.nom.value.trim() || undefined,
    prenom: form.prenom.value.trim() || undefined,
    telephone: form.telephone.value.trim() || undefined,
    profile: {
      nom: form.profile_nom.value.trim() || form.nom.value.trim(),
      ville: form.profile_ville.value.trim() || undefined,
      specialty: role === 'medecin' ? form.profile_specialty.value || undefined : undefined,
      other: role === 'medecin' && form.profile_specialty.value === 'autre' ? form.elements.other.value.trim() : undefined,
    },
  };
  const errEl = document.getElementById('auth-error');
  errEl.textContent = '';
  try {
    const { token, user } = await apiAuthFetch('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
    setAuthToken(token);
    currentUser = user;
    onAuthSuccess();
  } catch (err) {
    errEl.textContent = err.message;
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const form = e.target;
  const errEl = document.getElementById('auth-error');
  errEl.textContent = '';
  try {
    const { token, user } = await apiAuthFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: form.username.value.trim(), password: form.password.value }),
    });
    setAuthToken(token);
    currentUser = user;
    onAuthSuccess();
  } catch (err) {
    errEl.textContent = err.message;
  }
}

function onAuthSuccess() {
  if (sessionStorage.getItem('sc-centre-link')) {
    location.replace('/centre.html');
    return;
  }
  hideAuthOverlay();
  document.getElementById('guest-root').classList.add('hidden');
  document.getElementById('app-root').classList.remove('hidden');
  document.getElementById('nav-logout').classList.remove('hidden');
  document.getElementById('nav-username').textContent = currentUser.username;
  document.getElementById('nav-username').classList.remove('hidden');

  const staff = ['assistant', 'infirmier'].includes(currentUser.role);
  document.getElementById('appointment-calendar').classList.toggle('hidden', !staff && !['medecin','patient','labo'].includes(currentUser.role));
  document.getElementById('employment-panel').classList.toggle('hidden', !['patient','rh','super_admin'].includes(currentUser.role));
  document.getElementById('insurance-form-link').classList.toggle('hidden', !['patient','medecin','pharmacie','labo','assurance','infirmier','assistant'].includes(currentUser.role));
  document.getElementById('care-flow').classList.toggle('hidden', !['medecin', 'patient', 'pharmacie', 'labo'].includes(currentUser.role));
  window.dispatchEvent(new Event('santeconnect-session'));
  document.getElementById('doctor-team').classList.toggle('hidden', currentUser.role !== 'medecin');
  document.getElementById('staff-workspace').classList.toggle('hidden', !staff);
  if (!staff && currentUser.role !== 'rh') void loadPharmaciesLabos();
  const roleCards = document.querySelectorAll('.role-grid .role-card');
  const role = currentUser.role === 'super_admin' ? 'superadmin' : currentUser.role;
  const assignedCard = Array.from(roleCards).find(card => card.dataset.role === role);
  if (assignedCard && currentUser.role !== 'super_admin') {
    const heading = document.querySelector('.role-header h1');
    const subtitle = document.querySelector('.role-header p');
    heading.dataset.t = 'role_' + role;
    subtitle.dataset.t = 'role_' + role + '_sub';
    heading.textContent = t(heading.dataset.t);
    subtitle.textContent = t(subtitle.dataset.t);
  }
  if (currentUser.role === 'super_admin') {
    roleCards.forEach(c => c.style.display = ['assistant', 'infirmier'].includes(c.dataset.role) ? 'none' : '');
    const adminCard = document.querySelector('.role-card[data-role="superadmin"]');
    if (adminCard) adminCard.style.display = '';
    setRole('superadmin');
    loadSuperAdminPanel();
  } else {
    // Restrict the visible role cards to the account's own role — this is a real account, not a demo switcher.
    roleCards.forEach(c => { c.style.display = c.dataset.role === currentUser.role ? '' : 'none'; });
    setRole(currentUser.role);
  }
}

function logout() {
  localStorage.removeItem('sc-centre-index');
  sessionStorage.removeItem('sc-centre-link');
  setAuthToken(null);
  currentUser = null;
  location.reload();
}

async function loadSuperAdminPanel() {
  try {
    const perms = await apiAuthFetch('/admin/permissions');
    renderPermissionsMatrix(perms);
    const users = await apiAuthFetch('/admin/users');
    renderUsersTable(users);
  } catch (err) {
    showToast('⚠ ' + err.message, true);
  }
}

const MODULE_TRANSLATION_KEYS = {
  can_view_ordonnances: 'admin_module_ordonnances',
  can_view_patients: 'admin_module_patients',
  can_view_pharmacies: 'admin_module_pharmacies',
  can_view_laboratoires: 'admin_module_laboratoires',
  can_view_assurances: 'admin_module_assurances',
  can_view_transactions: 'admin_module_transactions',
  can_manage_users: 'admin_module_users',
};

function renderPermissionsMatrix(perms) {
  const modules = Object.keys(MODULE_TRANSLATION_KEYS);
  const rows = perms.map(p => `
    <tr>
      <td style="font-weight:600">${p.role}</td>
      ${modules.map(m => `
        <td style="text-align:center">
          <input type="checkbox" ${p[m] ? 'checked' : ''} ${p.role === 'super_admin' ? 'disabled' : ''}
            onchange="updatePermission('${p.role}','${m}',this.checked)">
        </td>`).join('')}
    </tr>`).join('');

  document.getElementById('rights-matrix').innerHTML = `
    <table class="stock-table">
      <thead><tr><th>${t('admin_col_role')}</th>${modules.map(m => `<th>${t(MODULE_TRANSLATION_KEYS[m])}</th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

async function updatePermission(role, key, value) {
  try {
    await apiAuthFetch('/admin/permissions/' + role, { method: 'PUT', body: JSON.stringify({ [key]: value }) });
    showToast('✅ ' + t('admin_rights_updated') + ' ' + role);
  } catch (err) {
    showToast('⚠ ' + err.message, true);
  }
}

async function removeAccount(user, button) {
  const warning = interfaceLanguage.text('Suppression définitive du compte. Les accès seront révoqués et les dossiers de soins conservés. Saisissez l’identifiant pour confirmer.');
  const username = window.prompt(warning + '\n\n' + user.username);
  if (username === null) return;
  if (username !== user.username) {
    showToast(interfaceLanguage.text('Identifiant incorrect. Aucune suppression effectuée.'), true);
    return;
  }
  button.disabled = true;
  try {
    await apiAuthFetch('/admin/users/' + user.id, {
      method: 'DELETE', body: JSON.stringify({ username }),
    });
    button.closest('tr').remove();
    showToast(interfaceLanguage.text('Compte supprimé.'));
  } catch (err) {
    showToast(interfaceLanguage.text(err.message), true);
  } finally {
    button.disabled = false;
  }
}

function editAccount(user, users) {
  const dialog = document.getElementById('account-editor');
  const form = document.getElementById('account-edit-form');
  const fields = form.elements;
  const error = document.getElementById('edit-error');
  const submit = form.querySelector('[type=submit]');
  const cancel = document.getElementById('edit-cancel');
  const roles = ['patient','medecin','pharmacie','labo','assurance','rh','assistant','infirmier'];
  const protectedRole = user.role === 'super_admin';
  form.reset();
  error.textContent = '';
  document.getElementById('edit-account-name').textContent = user.username;
  for (const key of ['username','email','nom','prenom','telephone']) fields[key].value = user[key] || '';
  fields.role.replaceChildren(...(protectedRole ? ['super_admin'] : roles).map(role =>
    new Option(t('role_' + (role === 'super_admin' ? 'superadmin' : role)), role)));
  fields.role.value = user.role;
  fields.role.disabled = protectedRole;
  const doctors = users.filter(item => item.role === 'medecin' && item.is_active && item.id !== user.id);
  fields.team_owner_id.replaceChildren(new Option(interfaceLanguage.text('Sélectionnez un médecin actif.'), ''),
    ...doctors.map(item => new Option([item.prenom, item.nom, item.username].filter(Boolean).join(' · '), item.id)));
  fields.team_owner_id.value = user.team_owner_id || '';
  function adjust() {
    const role = fields.role.value;
    const team = ['assistant','infirmier'].includes(role);
    const changed = role !== user.role;
    const site = changed && ['medecin','pharmacie','labo','assurance'].includes(role);
    fields.email.required = EMAIL_REQUIRED_ROLES.has(role);
    fields.nom.required = fields.prenom.required = role === 'medecin';
    document.getElementById('edit-owner-group').hidden = !team;
    fields.team_owner_id.required = team;
    document.getElementById('edit-site-group').hidden = !site;
    fields.establishment.required = site;
    document.getElementById('edit-role-note').hidden = !changed && (!team || fields.team_owner_id.value === user.team_owner_id);
  }
  fields.role.onchange = fields.team_owner_id.onchange = adjust;
  adjust();
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (submit.disabled) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    const payload = { version:user.session_version, role:fields.role.value };
    for (const key of ['username','email','nom','prenom','telephone']) payload[key] = fields[key].value.trim() || null;
    if (fields.team_owner_id.required) payload.team_owner_id = fields.team_owner_id.value;
    if (fields.establishment.required) payload.establishment = fields.establishment.value.trim();
    if (payload.role !== user.role && !window.confirm(interfaceLanguage.text('Confirmer le changement de rôle ?'))) return;
    submit.disabled = cancel.disabled = true;
    error.textContent = '';
    try {
      await apiAuthFetch('/admin/users/' + user.id, { method:'PUT', body:JSON.stringify(payload) });
      dialog.close();
      if (user.id === currentUser.id) return logout();
      document.getElementById('subscription-quote').hidden = true;
      await loadSuperAdminPanel();
      showToast(interfaceLanguage.text('Compte modifié.'));
    } catch (err) {
      error.textContent = err.message;
    } finally {
      submit.disabled = cancel.disabled = false;
    }
  };
  dialog.showModal();
}

function renderUsersTable(users) {
  const table = document.createElement('table');
  table.className = 'stock-table';
  const headings = table.createTHead().insertRow();
  for (const key of ['admin_col_user', 'admin_col_email', 'admin_col_role', 'admin_col_active', null]) {
    const label = document.createElement('th');
    label.scope = 'col';
    label.textContent = key ? t(key) : '';
    headings.append(label);
  }
  const body = table.createTBody();
  for (const user of users) {
    const row = body.insertRow();
    for (const value of [user.username, user.email || '—', user.role, user.is_active ? '✅' : '❌']) {
      row.insertCell().textContent = value;
    }
    const actions = row.insertCell();
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn-sm';
    edit.textContent = 'Modifier';
    edit.addEventListener('click', () => editAccount(user, users));
    actions.append(edit);
    if (user.role === 'super_admin') {
      actions.append(' ', document.createTextNode('Compte protégé'));
      continue;
    }
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'btn-sm';
    toggle.textContent = user.is_active ? t('admin_deactivate') : t('admin_activate');
    toggle.addEventListener('click', () => toggleUserActive(user.id, !user.is_active));
    actions.append(toggle);
    if (['medecin', 'pharmacie', 'labo', 'assurance'].includes(user.role)) {
      const authorization = document.createElement('button');
      authorization.type = 'button';
      authorization.className = 'btn-sm';
      authorization.textContent = user.role === 'assurance'
        ? (user.care_authorized ? 'Retirer l’habilitation mutuelle' : 'Habiliter à recevoir des dossiers')
        : (user.care_authorized ? 'Retirer l’habilitation soins' : 'Habiliter aux soins');
      authorization.addEventListener('click', async () => {
        if (!user.care_authorized && !window.confirm('Confirmez-vous avoir vérifié l’identité professionnelle de ce compte ?')) return;
        authorization.disabled = true;
        try {
          await apiAuthFetch('/admin/users/' + user.id, { method: 'PUT',
            body: JSON.stringify({ care_authorized: !user.care_authorized }) });
          await loadSuperAdminPanel();
        } catch (err) {
          showToast(err.message, true);
        } finally {
          authorization.disabled = false;
        }
      });
      actions.append(authorization);
      if (user.is_active && user.role !== 'assurance') {
        const quote = document.createElement('button');
        quote.type = 'button';
        quote.className = 'btn-sm';
        quote.textContent = 'Abonnement';
        quote.addEventListener('click', () => openSubscriptionQuote(user));
        actions.append(quote);
      }
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn-sm btn-sm-reject';
    remove.textContent = 'Supprimer';
    remove.addEventListener('click', () => removeAccount(user, remove));
    actions.append(remove);
  }
  document.getElementById('users-table').replaceChildren(table);
}

async function toggleUserActive(id, is_active) {
  try {
    await apiAuthFetch('/admin/users/' + id, { method: 'PUT', body: JSON.stringify({ is_active }) });
    loadSuperAdminPanel();
  } catch (err) {
    showToast('⚠ ' + err.message, true);
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('nav-logout').addEventListener('click', logout);
  document.getElementById('tab-login-btn').addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('tab-register-btn').addEventListener('click', () => switchAuthTab('register'));
  const guest = document.getElementById('guest-root');
  document.getElementById('guest-continue').addEventListener('click', () => {
    hideAuthOverlay();
    guest.classList.remove('hidden');
    guest.querySelector('h1').focus();
  });
  for (const [button, tab] of [['guest-sign-in', 'login'], ['guest-sign-up', 'register']]) {
    document.getElementById(button).addEventListener('click', () => {
      showAuthOverlay();
      switchAuthTab(tab);
      document.getElementById(tab + '-form').elements.namedItem('username').focus();
    });
  }
  document.getElementById('register-form')?.addEventListener('submit', handleRegister);
  document.getElementById('login-form')?.addEventListener('submit', handleLogin);
  document.querySelectorAll('#register-form input[name="role"]').forEach(r => r.addEventListener('change', updateEmailRequirement));
  updateEmailRequirement();

  const token = authToken();
  if (!token) { showAuthOverlay(); return; }
  try {
    const { user } = await apiAuthFetch('/auth/me');
    currentUser = user;
    onAuthSuccess();
  } catch (error) {
    if ([401, 403, 404].includes(error.status)) setAuthToken(null);
    showAuthOverlay();
  }
});
