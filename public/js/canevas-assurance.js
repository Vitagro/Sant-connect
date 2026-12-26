const form = document.getElementById('insurance-template');
const summary = document.getElementById('insurance-summary');
const status = document.getElementById('insurance-status');
const print = document.getElementById('insurance-print');
const fullExport = document.getElementById('insurance-download');
const recapExport = document.getElementById('insurance-download-summary');
const providers = [
  ['doctor', 'Médecin ou prescripteur'], ['pharmacy', 'Pharmacie'],
  ['lab', 'Laboratoire'], ['other', 'Autre intervenant'],
];
let exporting = false;
let formatter = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });

function parseCents(raw) {
  const value = raw.trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .replace('٫', ',');
  if (!value) return null;
  if (!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value)) return NaN;
  const [whole, fraction = ''] = value.split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function overview() {
  const sections = providers.map(([id, title]) => {
    const field = form.elements.namedItem(id + '-amount');
    const amount = parseCents(field.value);
    const invalid = Number.isNaN(amount);
    return { id, title, amount, invalid, field };
  });
  const checked = [...form.querySelectorAll('[data-attachments] input[type=checkbox]:checked')].map(field => field.parentElement.textContent.trim());
  const invalid = sections.some(section => section.invalid);
  const amounts = sections.filter(section => section.amount !== null && !section.invalid);
  const total = amounts.reduce((sum, section) => sum + section.amount, 0);
  return { sections, checked, invalid, total, recorded: amounts.length };
}

function append(parent, tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.append(node);
}

function drawSummary() {
  const data = overview();
  const list = summary.querySelector('dl');
  list.replaceChildren();
  for (const section of data.sections) {
    section.field.setAttribute('aria-invalid', String(section.invalid));
    append(list, 'dt', section.title);
    append(list, 'dd', section.invalid ? 'Montant à corriger' :
      section.amount === null ? 'Non renseigné' : formatter.format(section.amount / 100));
  }
  append(list, 'dt', 'Total des montants renseignés');
  append(list, 'dd', data.invalid ? 'À recalculer' : data.recorded ? formatter.format(data.total / 100) : 'Non renseigné');
  const files = typeof claimAttachments === 'undefined' ? 0 : claimAttachments.count();
  summary.querySelector('p').textContent = data.checked.length + ' ' + interfaceLanguage.text('pièce(s) cochée(s) sur') + ' ' +
    form.querySelectorAll('[data-attachments] input[type=checkbox]').length + ' · ' + files + ' ' + interfaceLanguage.text('fichier(s) joint(s)');
  fullExport.disabled = recapExport.disabled = data.invalid || exporting;
  status.textContent = data.invalid ? 'Saisissez des montants positifs avec au plus deux décimales. Exemple : 120,50.' : '';
  return data;
}

function formValue(field) {
  if (field.type === 'checkbox') return field.checked ? 'Cochée' : 'Non cochée';
  if (field.type === 'date' && field.value) {
    return field.value.split('-').reverse().join('/');
  }
  if (field.name.endsWith('-amount')) {
    const cents = parseCents(field.value);
    return cents === null ? '' : formatter.format(cents / 100);
  }
  return field.value.trim();
}
window.addEventListener('santeconnect-localized', () => {
  formatter = new Intl.NumberFormat(interfaceLanguage.locale, { style: 'currency', currency: 'MAD' });
  drawSummary();
});

function fullSections() {
  return [...form.querySelectorAll('fieldset:not([hidden])')].map(fieldset => ({
    title: fieldset.querySelector('legend').textContent.trim(),
    role: fieldset.dataset.contributor,
    layout: 'grid',
    rows: [...fieldset.querySelectorAll('label')].filter(label => !label.closest('.insurance-marks')).map(label => {
      const field = label.querySelector('input, textarea, select');
      return [[...label.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(' ').trim(),
        formValue(field), field.tagName === 'TEXTAREA', field.type === 'checkbox' ? field.checked : null];
    }),
    table: typeof tableDefinitions !== 'undefined' && tableDefinitions.has(fieldset) ? {
      headings: tableDefinitions.get(fieldset),
      rows: [...fieldset.querySelectorAll('.claim-table tbody tr')].map(row =>
        [...row.querySelectorAll('input')].map(formValue)).filter(row => row.some(Boolean)),
    } : null,
    signature: Boolean(fieldset.querySelector('.signature')),
    signatureOnly: Boolean(fieldset.querySelector('[data-signature-only]')),
    artifacts: typeof marks !== 'undefined' ? marks.get(fieldset) : null,
  }));
}

function recapSections(data) {
  const identification = ['insurer', 'insured', 'beneficiary'].map(name => {
    const field = form.elements.namedItem(name);
    return [field.parentElement.textContent.trim(), field.value.trim()];
  });
  const amounts = data.sections.map(section => [
    section.title, section.amount === null ? 'Non renseigné' : formatter.format(section.amount / 100),
  ]);
  amounts.push(['Total des montants renseignés', data.recorded ? formatter.format(data.total / 100) : 'Non renseigné']);
  return [
    { title: 'Assuré et organisme', rows: identification },
    { title: 'Montants acquittés', rows: amounts },
    { title: 'Pièces cochées', rows: data.checked.length ? data.checked.map(piece => [piece, 'Cochée']) : [['Aucune pièce cochée', '']] },
    ...(typeof claimAttachments !== 'undefined' && claimAttachments.count()
      ? [{ title:'Justificatifs ajoutés', rows:claimAttachments.overview() }] : []),
  ];
}

function wrapText(ctx, value, max) {
  const lines = [];
  for (const paragraph of value.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? line + ' ' + word : word;
      if (ctx.measureText(candidate).width <= max) { line = candidate; continue; }
      if (line) lines.push(line);
      line = '';
      for (const letter of word) {
        if (ctx.measureText(line + letter).width > max && line) { lines.push(line); line = ''; }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

function renderPages(title, sections) {
  const pages = [];
  const width = 1240;
  const height = 1754;
  const margin = 92;
  let ctx;
  let y;
  function text(value, x, at, size, bold = false, color = '#14243b') {
    ctx.font = (bold ? '700 ' : '') + size + 'px system-ui, Arial, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(value, x, at);
  }
  function nextPage() {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    pages.push(canvas);
    ctx = canvas.getContext('2d');
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    text('SantéConnect', margin, 78, 26, true, '#0a5c7f');
    text(title, margin, 128, 46, true);
    text('Document de préparation · vérifier le formulaire exigé par votre organisme.', margin, 194, 24);
    ctx.fillStyle = '#0a5c7f';
    ctx.fillRect(margin, 234, width - margin * 2, 4);
    text('Page ' + pages.length, margin, height - 68, 20, false, '#4e6174');
    y = 270;
  }
  function heading(value) {
    ctx.fillStyle = '#edf5f8';
    ctx.fillRect(margin, y, width - margin * 2, 53);
    text(value, margin + 14, y + 10, 26, true, '#063d55');
    y += 69;
  }
  function drawTable(section) {
    const table = section.table;
    if (!table?.rows.length) return;
    const x = margin + 16;
    const width = (1240 - x * 2) / table.headings.length;
    function cells(values, header) {
      ctx.font = (header ? '700 17px' : '19px') + ' system-ui, Arial, sans-serif';
      return values.map(value => wrapText(ctx, value || '—', width - 16));
    }
    function row(values, header) {
      const size = Math.max(...values.map(lines => lines.length)) * 24 + 12;
      values.forEach((lines, col) => {
        if (header) {
          ctx.fillStyle = '#edf5f8';
          ctx.fillRect(x + col * width,y,width,size);
        }
        ctx.strokeStyle = '#aebbc6';
        ctx.strokeRect(x + col * width,y,width,size);
        lines.forEach((line,index) => text(line,x + col * width + 8,y + 6 + index * 24,header ? 17 : 19,header));
      });
      y += size;
    }
    const top = cells(table.headings,true);
    const topHeight = Math.max(...top.map(lines => lines.length)) * 24 + 12;
    const output = table.rows.map(values => cells(values,false));
    const rowHeight = values => Math.max(...values.map(lines => lines.length)) * 24 + 12;
    if (y + topHeight + rowHeight(output[0]) > height - 105) { nextPage(); heading(section.title + ' (suite)'); }
    row(top,true);
    for (const values of output) {
      if (y + rowHeight(values) > height - 105) {
        nextPage();
        heading(section.title + ' (suite)');
        row(top,true);
      }
      row(values,false);
    }
    y += 16;
  }
  nextPage();
  for (const section of sections) {
    if (y + 155 > height - 105) nextPage();
    heading(section.title);
    const innerWidth = width - margin * 2 - 32;
    for (let index = 0; index < section.rows.length;) {
      const first = section.rows[index++];
      const columns = [first];
      const following = section.rows[index];
      if (section.layout === 'grid' && !first[2] && following && !following[2]) {
        columns.push(following);
        index++;
      }
      const gap = 36;
      const colWidth = columns.length === 2 ? (innerWidth - gap) / 2 : innerWidth;
      ctx.font = '27px system-ui, Arial, sans-serif';
      const wrapped = columns.map(([, value,, checked]) => checked == null ? wrapText(ctx, value || '—', colWidth) : []);
      ctx.font = '700 20px system-ui, Arial, sans-serif';
      const labels = columns.map(([label,,, checked]) => wrapText(ctx, label, colWidth - (checked == null ? 0 : 36)));
      const reserved = Math.max(...wrapped.map((lines, index) => labels[index].length * 24 + Math.min(lines.length, 15) * 35 + 18));
      if (y + reserved > height - 105) { nextPage(); heading(section.title + ' (suite)'); }
      const top = y;
      columns.forEach(([, , , checked], col) => {
        const x = margin + 16 + col * (colWidth + gap);
        if (checked != null) {
          ctx.strokeStyle = '#063d55';
          ctx.lineWidth = 2;
          ctx.strokeRect(x,top + 2,23,23);
          if (checked) {
            ctx.beginPath();
            ctx.moveTo(x + 4,top + 13);
            ctx.lineTo(x + 9,top + 19);
            ctx.lineTo(x + 20,top + 6);
            ctx.stroke();
          }
        }
        labels[col].forEach((label,index) => text(label,x + (checked == null ? 0 : 34),top + index * 24,20,true,'#4e6174'));
        let at = top + labels[col].length * 24 + (checked == null ? 7 : 0);
        for (const line of wrapped[col]) {
          if (at + 36 > height - 105) { nextPage(); heading(section.title + ' (suite)'); at = y; }
          const rtl = /^[\s\p{N}\p{P}]*\p{Script=Arabic}/u.test(line);
          ctx.direction = rtl ? 'rtl' : 'ltr';
          ctx.textAlign = rtl ? 'right' : 'left';
          text(line, rtl ? x + colWidth : x, at, 27);
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          at += 35;
        }
        y = Math.max(y, at + 14);
      });
    }
    drawTable(section);
    if (section.signature) {
      if (y + 151 > height - 105) { nextPage(); heading(section.title + ' (suite)'); }
      const boxWidth = (width - margin * 2 - 56) / 2;
      const signatureFields = section.signatureOnly ? [['signature','Signature de l’assuré']] : [['signature','Signature'],['stamp','Cachet']];
      for (const [index, [kind, label]] of signatureFields.entries()) {
        const x = margin + 16 + index * (boxWidth + 24);
        text(label, x, y, 21, true, '#4e6174');
        ctx.strokeStyle = '#9fadb9';
        ctx.strokeRect(x, y + 30, boxWidth, 96);
        const entry = section.artifacts?.[kind];
        if (entry?.filled) {
          const scale = Math.min((boxWidth - 10) / entry.canvas.width, 86 / entry.canvas.height);
          const w = entry.canvas.width * scale;
          const h = entry.canvas.height * scale;
          ctx.drawImage(entry.canvas, x + (boxWidth - w) / 2, y + 30 + (96 - h) / 2, w, h);
        }
      }
      y += 144;
    }
    y += 24;
  }
  return pages;
}

async function download(recap) {
  if (exporting) return;
  const current = drawSummary();
  if (current.invalid) return;
  const sections = recap ? recapSections(current) : [...fullSections(), ...recapSections(current).slice(1, 2)];
  exporting = true;
  fullExport.disabled = recapExport.disabled = true;
  status.textContent = 'Préparation du PDF…';
  try {
    const title = recap ? 'Récapitulatif des frais et pièces' : 'Canevas de dossier d’assurance';
    const doc = await window.PDFLib.PDFDocument.create();
    doc.setTitle(title);
    const canvases = renderPages(title, sections);
    if (!recap) canvases.push(...claimAttachments.pages());
    for (const canvas of canvases) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const image = await doc.embedPng(await blob.arrayBuffer());
      const page = doc.addPage([595.28, 841.89]);
      page.drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
    }
    const blob = new Blob([await doc.save()], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = recap ? 'Recapitulatif-assurance-SanteConnect.pdf' : 'Dossier-assurance-SanteConnect.pdf';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = 'Téléchargement du PDF lancé.';
  } catch (error) {
    status.textContent = error.message.startsWith('Attendez') ? error.message :
      'Le PDF n’a pas pu être créé. Réessayez ou utilisez Imprimer.';
  } finally {
    exporting = false;
    fullExport.disabled = recapExport.disabled = overview().invalid;
  }
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', drawSummary);
fullExport.addEventListener('click', () => void download(false));
recapExport.addEventListener('click', () => void download(true));
print.addEventListener('click', () => { drawSummary(); window.print(); });
window.addEventListener('pagehide', () => {
  form.reset();
  if (typeof markControls !== 'undefined') markControls.forEach(clear => clear());
  drawSummary();
});
drawSummary();
