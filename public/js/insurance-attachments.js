const claimAttachments = (() => {
  const picker = document.getElementById('claim-attachment-files');
  const kind = document.getElementById('claim-attachment-kind');
  const status = document.getElementById('claim-attachment-status');
  const list = document.getElementById('claim-attachment-list');
  const preview = document.getElementById('claim-attachment-preview');
  const previewCanvas = preview.querySelector('canvas');
  const previous = document.getElementById('claim-attachment-prev');
  const next = document.getElementById('claim-attachment-next');
  const pageLabel = document.getElementById('claim-attachment-page');
  const records = [];
  const limitBytes = 4 * 1024 * 1024;
  const limitPages = 5;
  let importing = false;
  let previewRecord = null;
  let previewIndex = 0;
  let pdfLibrary;
  let revision = 0;

  function totalPages() {
    return records.reduce((total, record) => total + record.pages.length, 0);
  }
  function pageCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = 1240;
    canvas.height = 1754;
    const context = canvas.getContext('2d', { alpha:false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function compose(source, name, category, index, pages) {
    const canvas = pageCanvas();
    const context = canvas.getContext('2d');
    context.fillStyle = '#063d55';
    context.font = 'bold 27px system-ui';
    context.fillText(category + ' · ' + (index+1) + '/' + pages, 54, 60, 1120);
    context.font = '22px system-ui';
    context.fillText(name,54,97,1120);
    const scale = Math.min(1132 / source.width, 1560 / source.height);
    const width = source.width * scale, height = source.height * scale;
    context.drawImage(source,(canvas.width-width)/2,135,width,height);
    return canvas;
  }

  async function loadPdf(file, available, name, category) {
    pdfLibrary ||= import('/api/document-assets/pdf.mjs').catch(error => { pdfLibrary = null; throw error; });
    const engine = await pdfLibrary;
    engine.GlobalWorkerOptions.workerSrc = '/api/document-assets/pdf.worker.mjs';
    const task = engine.getDocument({ data:new Uint8Array(await file.arrayBuffer()), isEvalSupported:false, useWasm:false,
      enableXfa:false, maxImageSize:12000000 });
    try {
      const document = await task.promise;
      if (document.numPages > available) throw new Error('Ce PDF dépasse le nombre de pages encore disponibles.');
      const pages = [];
      for (let number = 1; number <= document.numPages; number++) {
        const page = await document.getPage(number);
        const size = page.getViewport({scale:1});
        const viewport = page.getViewport({scale:Math.min(1132/size.width,1560/size.height)});
        const scratch = globalThis.document.createElement('canvas');
        scratch.width = Math.max(1,Math.ceil(viewport.width));
        scratch.height = Math.max(1,Math.ceil(viewport.height));
        await page.render({canvas:scratch,canvasContext:scratch.getContext('2d'),viewport,background:'#ffffff'}).promise;
        pages.push(compose(scratch,name,category,number-1,document.numPages));
        scratch.width = scratch.height = 1;
        page.cleanup();
      }
      return pages;
    } finally { await task.destroy(); }
  }

  async function read(file, available, category) {
    if (!file.size || file.size > limitBytes) throw new Error('Le fichier doit faire au maximum 4 Mo.');
    if (!available) throw new Error('La limite de cinq pages est atteinte.');
    const name = file.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,120) || 'Justificatif';
    const header = new Uint8Array(await file.slice(0,8).arrayBuffer());
    const signature = [...header].map(value=>value.toString(16).padStart(2,'0')).join('');
    if (signature.startsWith('255044462d')) return { name,category,pages:await loadPdf(file,available,name,category) };
    if (!signature.startsWith('ffd8ff') && signature !== '89504e470d0a1a0a') throw new Error('Format non reconnu. Utilisez PDF, JPG ou PNG.');
    const image = await createImageBitmap(file);
    try {
      if (image.width * image.height > 24000000) throw new Error('Image trop grande. Réduisez sa résolution.');
      return { name,category,pages:[compose(image,name,category,0,1)] };
    } finally { image.close(); }
  }

  function updatePreview() {
    preview.hidden = !previewRecord;
    if (!previewRecord) {
      previewCanvas.width = previewCanvas.height = 1;
      return;
    }
    const source = previewRecord.pages[previewIndex];
    previewCanvas.width = source.width;
    previewCanvas.height = source.height;
    previewCanvas.getContext('2d').drawImage(source,0,0);
    pageLabel.textContent = (previewIndex+1) + ' / ' + previewRecord.pages.length;
    previous.disabled = previewIndex === 0;
    next.disabled = previewIndex === previewRecord.pages.length-1;
  }
  previous.addEventListener('click', () => { if (previewIndex>0) { previewIndex--; updatePreview(); } });
  next.addEventListener('click', () => { if (previewRecord && previewIndex<previewRecord.pages.length-1) { previewIndex++; updatePreview(); } });
  document.getElementById('claim-attachment-close').addEventListener('click', () => { previewRecord = null; updatePreview(); });

  function action(label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = label;
    button.addEventListener('click',handler);
    return button;
  }
  function refresh() {
    list.replaceChildren(...records.map(record => {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = [record.category,record.name,record.pages.length+' '+interfaceLanguage.text('page(s)')].join(' · ');
      item.append(label,action('Aperçu', () => {
        previewRecord = record;
        previewIndex = 0;
        updatePreview();
      }),action('Retirer', () => {
        records.splice(records.indexOf(record),1);
        if (previewRecord === record) { previewRecord=null; updatePreview(); }
        status.textContent = 'Pièce retirée.';
        refresh();
      }));
      return item;
    }));
    drawSummary();
    document.getElementById('delivery-form').elements.consent.checked = false;
  }

  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    const category = kind.selectedOptions[0].textContent;
    const started = revision;
    picker.value = '';
    if (!files.length || importing) return;
    picker.disabled = importing = true;
    status.textContent = 'Lecture des justificatifs…';
    const errors = [];
    try {
      for (const file of files) {
        if (records.length >= 5) { errors.push('La limite de cinq fichiers est atteinte.'); break; }
        try {
          const record = await read(file, limitPages-totalPages(), category);
          if (started !== revision) break;
          records.push(record);
        } catch (error) { errors.push(error.message || 'La pièce n’a pas pu être lue.'); }
      }
    } finally {
      picker.disabled = importing = false;
      status.textContent = [records.length + ' fichier(s), ' + totalPages() + ' page(s).',...errors].join(' ');
      refresh();
    }
  });
  window.addEventListener('pagehide', () => {
    revision++;
    for (const record of records) for (const canvas of record.pages) canvas.width=canvas.height=1;
    records.length = 0;
    previewRecord = null;
    updatePreview();
    refresh();
  });
  return {
    count: () => records.length,
    overview: () => records.map(({category,name,pages})=>[category+' · '+name,pages.length+' page(s)']),
    pages: () => {
      if (importing) throw new Error('Attendez la fin de la lecture des pièces justificatives.');
      return records.flatMap(record => record.pages);
    },
  };
})();
