document.getElementById('insurance-template').addEventListener('submit', event => event.preventDefault());
document.getElementById('insurance-print').addEventListener('click', () => window.print());
window.addEventListener('pagehide', () => document.getElementById('insurance-template').reset());
