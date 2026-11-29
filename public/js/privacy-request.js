const form = document.getElementById('privacy-request');
const status = document.getElementById('privacy-request-status');
const submit = form.querySelector('button');
form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = true;
  status.textContent = '';
  try {
    const response = await fetch('/api/public-trust/privacy', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Envoi indisponible. Réessayez plus tard.');
    form.reset();
    status.textContent = 'Demande enregistrée. L’équipe pourra vous contacter à l’adresse indiquée.';
  } catch (error) { status.textContent = error.message; }
  finally { submit.disabled = false; }
});
