(() => {
  const register = document.getElementById('register-specialty');
  const composer = document.getElementById('composer-specialty');
  const form = document.getElementById('doctor-specialty-form');
  const doctor = form.elements.specialty;
  const save = form.querySelector('button');
  const status = document.getElementById('doctor-specialty-status');
  const panel = document.getElementById('doctor-directory-profile');
  function toggleOther(select) {
    const field = select.form.elements.other;
    const visible = select.value === 'autre' && !select.closest('[hidden]');
    field.parentElement.hidden = field.disabled = !visible;
    field.required = visible;
    if (!visible) field.value = '';
  }

  function showProfile(profile) {
    doctor.value = profile.specialty || '';
    toggleOther(doctor);
    form.elements.other.value = profile.other || '';
    if (profile.specialty) {
      setSpecialty(profile.specialty);
      custom.value = profile.other || '';
    }
    window.dispatchEvent(new CustomEvent('santeconnect-doctor-profile', { detail: profile }));
  }

  function refreshOptions() {
    renderSpecialtyOptions(register, '');
    renderSpecialtyOptions(composer);
    renderSpecialtyOptions(doctor, '');
    composer.add(new Option(t('spec_kine'), 'kine'));
    if (specialtyCode(currentSpecialty) || currentSpecialty === 'kine') composer.value = currentSpecialty;
  }

  refreshOptions();
  for (const select of [register, doctor]) {
    select.addEventListener('change', () => {
      toggleOther(select);
      if (select === doctor) status.textContent = '';
    });
  }
  register.form.addEventListener('change', event => {
    if (event.target.name === 'role') toggleOther(register);
  });
  window.addEventListener('santeconnect-language', refreshOptions);
  window.addEventListener('santeconnect-localized', refreshOptions);
  composer.addEventListener('change', () => setSpecialty(composer.value));
  const title = document.getElementById('med-titre');
  const custom = document.getElementById('composer-other');
  custom.addEventListener('input', () => custom.parentElement.classList.remove('has-error'));
  title.addEventListener('change', () => {
    if (title.value === 'autre') {
      setSpecialty('autre');
      custom.focus();
    } else if (currentSpecialty === 'autre') {
      setSpecialty(specialtyCode(title.value) || 'generaliste');
    }
  });

  window.addEventListener('santeconnect-session', async () => {
    panel.hidden = currentUser?.role !== 'medecin';
    if (panel.hidden) return;
    status.textContent = '';
    save.disabled = doctor.disabled = true;
    try {
      const profile = await apiAuthFetch('/appointments/specialty');
      showProfile(profile);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      save.disabled = doctor.disabled = false;
    }
  });

  const saveInfo = document.getElementById('doctor-info-save');
  const infoStatus = document.getElementById('doctor-info-status');
  const fields = { nom:'nom', prenom:'prenom', inpe:'inpe', rpps:'rpps', assurance:'assurance',
    cabinet:'cabinet', adresse:'adresse', ville:'ville', telephone:'tel', email:'email' };
  async function professionalInfo(write) {
    if (currentUser?.role !== 'medecin') return;
    const inputs = Object.entries(fields).map(([key, id]) => [key, document.getElementById('med-' + id)]);
    const values = Object.fromEntries(inputs.map(([key, input]) => [key, input.value]));
    saveInfo.disabled = true;
    for (const [, input] of inputs) input.disabled = true;
    try {
      const data = await apiAuthFetch('/appointments/professional-profile', write
        ? { method: 'PUT', body: JSON.stringify(values) } : {});
      for (const [key, input] of inputs) input.value = data[key] || '';
      infoStatus.textContent = write ? 'Informations enregistrées.' : '';
    } catch (error) {
      infoStatus.textContent = error.message;
    } finally {
      saveInfo.disabled = false;
      for (const [, input] of inputs) input.disabled = false;
    }
  }
  window.addEventListener('santeconnect-session', () => void professionalInfo(false));
  saveInfo.addEventListener('click', () => void professionalInfo(true));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (currentUser?.role !== 'medecin') return;
    save.disabled = doctor.disabled = true;
    const other = doctor.value === 'autre' ? form.elements.other.value.trim() : undefined;
    form.elements.other.disabled = true;
    try {
      const profile = await apiAuthFetch('/appointments/specialty', {
        method: 'PUT', body: JSON.stringify({ specialty: doctor.value, other }),
      });
      showProfile(profile);
      status.textContent = 'Votre spécialité a été enregistrée dans l’annuaire.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      save.disabled = doctor.disabled = false;
      toggleOther(doctor);
    }
  });
})();
