(() => {
  const register = document.getElementById('register-specialty');
  const composer = document.getElementById('composer-specialty');
  const form = document.getElementById('doctor-specialty-form');
  const doctor = form.elements.specialty;
  const save = form.querySelector('button');
  const status = document.getElementById('doctor-specialty-status');
  function notifyProfile(specialty) {
    window.dispatchEvent(new CustomEvent('santeconnect-doctor-profile', { detail: specialty }));
  }

  function refreshOptions() {
    renderSpecialtyOptions(register, '');
    renderSpecialtyOptions(composer);
    renderSpecialtyOptions(doctor, '');
    composer.add(new Option(t('spec_kine'), 'kine'));
    if (specialtyCode(currentSpecialty) || currentSpecialty === 'kine') composer.value = currentSpecialty;
  }

  refreshOptions();
  window.addEventListener('santeconnect-language', refreshOptions);
  composer.addEventListener('change', () => setSpecialty(composer.value));

  window.addEventListener('santeconnect-session', async () => {
    if (currentUser?.role !== 'medecin') return;
    save.disabled = true;
    try {
      const profile = await apiAuthFetch('/appointments/specialty');
      doctor.value = profile.specialty || '';
      notifyProfile(doctor.value);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      save.disabled = false;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      const profile = await apiAuthFetch('/appointments/specialty', {
        method: 'PUT', body: JSON.stringify({ specialty: doctor.value }),
      });
      notifyProfile(profile.specialty);
      status.textContent = 'Votre spécialité a été enregistrée dans l’annuaire.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      save.disabled = false;
    }
  });
})();
